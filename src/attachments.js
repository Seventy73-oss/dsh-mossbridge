import { AsyncLocalStorage } from 'node:async_hooks'
import { extname } from 'node:path'

const types = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif',
  '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.flac': 'audio/flac', '.aac': 'audio/aac',
  '.m4a': 'audio/mp4', '.ogg': 'audio/ogg', '.opus': 'audio/ogg', '.mp4': 'video/mp4',
  '.m4v': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm', '.mpeg': 'video/mpeg',
  '.mpg': 'video/mpeg', '.avi': 'video/x-msvideo', '.mkv': 'video/x-matroska',
}
const limit = 18 * 1024 * 1024
const kindName = { image: '图片', audio: '音频', video: '视频' }

function matches(bytes, mime) {
  const header = bytes.toString('latin1', 0, 12)
  switch (mime) {
    case 'image/png': return bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a'
    case 'image/jpeg': return bytes[0] === 0xff && bytes[1] === 0xd8
    case 'image/webp': return header.startsWith('RIFF') && header.slice(8, 12) === 'WEBP'
    case 'image/gif': return header.startsWith('GIF8')
    case 'audio/wav': return header.startsWith('RIFF') && header.endsWith('WAVE')
    case 'audio/mpeg': return header.startsWith('ID3') || bytes[0] === 255 && (bytes[1] & 224) === 224
    case 'audio/flac': return header.startsWith('fLaC')
    case 'audio/ogg': return header.startsWith('OggS')
    case 'audio/aac': return bytes[0] === 255 && (bytes[1] & 246) === 240
    case 'video/webm': case 'video/x-matroska': return bytes.subarray(0, 4).toString('hex') === '1a45dfa3'
    case 'video/mpeg': return bytes.subarray(0, 3).toString('hex') === '000001'
    case 'video/x-msvideo': return header.startsWith('RIFF') && header.endsWith('AVI ')
    default: return header.slice(4, 8) === 'ftyp'
  }
}

export function imageTarget(ref) {
  return { width: ref.width, height: ref.height, maxImageBytes: 4 * 1024 * 1024, imageTargetBytes: 3500000 }
}

export function createMediaBridge(attachments) {
  // The host projects file blocks to text before dispatch. Retain the user's
  // references for this iterator only, not a global map of paths or sessions.
  const scope = new AsyncLocalStorage()
  function capture(options, next) {
    if (options.provider !== 'mossbridge' || options.purpose) return next()
    // DSH also uses role=user for its own context updates after a human prompt.
    const index = options.messages.findLastIndex(m => m.role === 'user' && (!m.source || m.source.kind === 'user'))
    const message = options.messages[index]
    if (!message?.content.some(b => b.type === 'image' || b.type === 'file')) return next()
    const context = { message, index, session: options.sessionId, model: options.model }
    const it = scope.run(context, () => next()[Symbol.asyncIterator]())
    return {
      [Symbol.asyncIterator]() { return this },
      next: value => scope.run(context, () => it.next(value)),
      return: value => scope.run(context, () => it.return?.(value) ?? Promise.resolve({ done: true, value })),
    }
  }

  async function prepare(options, inputs, formats) {
    const original = scope.getStore()
    let remaining = limit
    const messages = []
    for (const [i, message] of options.messages.entries()) {
      const current = original && original.session === options.sessionId && original.model === options.model &&
        message.role === 'user' && (original.message.id ? original.message.id === message.id : original.index === i)
      const content = []
      for (const [j, block] of message.content.entries()) {
        options.signal?.throwIfAborted()
        const source = current && original.message.content[j]
        if (block.type === 'image' && block.offloaded) {
          content.push({ type: 'text', text: '[Image offloaded from context]' })
          continue
        }
        const file = source?.type === 'file' ? source.attachment : null
        const mime = file ? types[extname(file.name).toLowerCase()] : null
        if (source?.type === 'image' && !inputs.includes('image') && !source.offloaded) {
          throw new Error('此模型未开启图片输入，请在模型设置中核对协议与能力。')
        }
        if (!mime && block.type !== 'image') { content.push(block); continue }
        const type = mime ? mime.split('/')[0] : 'image'
        if (!inputs.includes(type)) throw new Error(`此模型或协议未开启${kindName[type]}输入，请检查模型设置。`)
        let data, mediaType
        if (file) {
          if (!formats[type]?.includes(mime)) throw new Error(`当前协议不支持 ${mime}。`)
          if (!file.bytes || file.bytes > remaining) throw new Error('媒体为空或超出单次 18 MiB 限制。')
          const parts = []
          let size = 0
          for await (const chunk of attachments.readFileStream(file, options.signal)) {
            size += chunk.length
            if (size > file.bytes) throw new Error('媒体大小不匹配。')
            parts.push(chunk)
          }
          data = Buffer.concat(parts)
          if (size !== file.bytes || !matches(data, mime)) throw new Error('媒体内容与文件格式不符，请检查附件。')
          mediaType = mime
        } else {
          const image = await attachments.readImageRequest(block.attachment, imageTarget(block.attachment), options.signal)
          data = Buffer.from(image.data)
          mediaType = image.mediaType
          if (!formats.image?.includes(mediaType)) throw new Error(`当前协议不支持 ${mediaType}。`)
        }
        remaining -= data.length
        if (remaining < 0) throw new Error('单次请求的媒体总量不能超过 18 MiB。')
        content.push({ type, mediaType, data: data.toString('base64') })
      }
      messages.push({ ...message, content })
    }
    return messages
  }
  return { capture, prepare }
}
