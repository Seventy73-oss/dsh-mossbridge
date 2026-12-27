window.__ModuleLoader__.load({
  id: 'dsh-mossbridge',
  factory(require) {
    const { createElement: h, useState, useEffect, useRef, useId } = require('react')
    const ns = 'mossbridge'
    // Older linked builds left the bare provider ID registered until the page closed.
    const locale = 'mossbridge.settings'
    const tabs = ['account', 'keys', 'models', 'media', 'network']
    const wires = { chat: 'OpenAI Chat', responses: 'OpenAI Responses', anthropic: 'Anthropic Messages', gemini: 'Gemini Native' }
    const wireEndpoints = { chat: 'Chat Completions', responses: 'Responses', anthropic: 'Messages', gemini: 'Gemini' }
    const vendorNames = { '智谱': 'Z.ai', '阶跃星辰': 'StepFun', '阿里巴巴': 'Alibaba', '字节跳动': 'ByteDance', '小米': 'Xiaomi', '百度': 'Baidu' }
    const vendorKeys = { Google: 'google', Anthropic: 'anthropic', DeepSeek: 'deepseek', OpenAI: 'openai', '智谱': 'zai', 'Z.ai': 'zai',
      MiniMax: 'minimax', Moonshot: 'moonshot', '阶跃星辰': 'stepfun', StepFun: 'stepfun', '阿里巴巴': 'alibaba', Alibaba: 'alibaba',
      '字节跳动': 'bytedance', ByteDance: 'bytedance', '小米': 'xiaomi', Xiaomi: 'xiaomi', '百度': 'baidu', Baidu: 'baidu' }
    // Static brand marks from @lobehub/icons-static-svg 1.107.0 (MIT). No URLs are loaded at runtime.
    const vendorArt = {"google":"<svg viewBox=\"0 0 24 24\" xmlns=\"http://www.w3.org/2000/svg\"><path d=\"M20.616 10.835a14.147 14.147 0 01-4.45-3.001 14.111 14.111 0 01-3.678-6.452.503.503 0 00-.975 0 14.134 14.134 0 01-3.679 6.452 14.155 14.155 0 01-4.45 3.001c-.65.28-1.318.505-2.002.678a.502.502 0 000 .975c.684.172 1.35.397 2.002.677a14.147 14.147 0 014.45 3.001 14.112 14.112 0 013.679 6.453.502.502 0 00.975 0c.172-.685.397-1.351.677-2.003a14.145 14.145 0 013.001-4.45 14.113 14.113 0 016.453-3.678.503.503 0 000-.975 13.245 13.245 0 01-2.003-.678z\" fill=\"#3186FF\"></path><path d=\"M20.616 10.835a14.147 14.147 0 01-4.45-3.001 14.111 14.111 0 01-3.678-6.452.503.503 0 00-.975 0 14.134 14.134 0 01-3.679 6.452 14.155 14.155 0 01-4.45 3.001c-.65.28-1.318.505-2.002.678a.502.502 0 000 .975c.684.172 1.35.397 2.002.677a14.147 14.147 0 014.45 3.001 14.112 14.112 0 013.679 6.453.502.502 0 00.975 0c.172-.685.397-1.351.677-2.003a14.145 14.145 0 013.001-4.45 14.113 14.113 0 016.453-3.678.503.503 0 000-.975 13.245 13.245 0 01-2.003-.678z\" fill=\"url(#lobe-icons-gemini-0-_R_0_)\"></path><path d=\"M20.616 10.835a14.147 14.147 0 01-4.45-3.001 14.111 14.111 0 01-3.678-6.452.503.503 0 00-.975 0 14.134 14.134 0 01-3.679 6.452 14.155 14.155 0 01-4.45 3.001c-.65.28-1.318.505-2.002.678a.502.502 0 000 .975c.684.172 1.35.397 2.002.677a14.147 14.147 0 014.45 3.001 14.112 14.112 0 013.679 6.453.502.502 0 00.975 0c.172-.685.397-1.351.677-2.003a14.145 14.145 0 013.001-4.45 14.113 14.113 0 016.453-3.678.503.503 0 000-.975 13.245 13.245 0 01-2.003-.678z\" fill=\"url(#lobe-icons-gemini-1-_R_0_)\"></path><path d=\"M20.616 10.835a14.147 14.147 0 01-4.45-3.001 14.111 14.111 0 01-3.678-6.452.503.503 0 00-.975 0 14.134 14.134 0 01-3.679 6.452 14.155 14.155 0 01-4.45 3.001c-.65.28-1.318.505-2.002.678a.502.502 0 000 .975c.684.172 1.35.397 2.002.677a14.147 14.147 0 014.45 3.001 14.112 14.112 0 013.679 6.453.502.502 0 00.975 0c.172-.685.397-1.351.677-2.003a14.145 14.145 0 013.001-4.45 14.113 14.113 0 016.453-3.678.503.503 0 000-.975 13.245 13.245 0 01-2.003-.678z\" fill=\"url(#lobe-icons-gemini-2-_R_0_)\"></path><defs><linearGradient gradientUnits=\"userSpaceOnUse\" id=\"lobe-icons-gemini-0-_R_0_\" x1=\"7\" x2=\"11\" y1=\"15.5\" y2=\"12\"><stop stop-color=\"#08B962\"></stop><stop offset=\"1\" stop-color=\"#08B962\" stop-opacity=\"0\"></stop></linearGradient><linearGradient gradientUnits=\"userSpaceOnUse\" id=\"lobe-icons-gemini-1-_R_0_\" x1=\"8\" x2=\"11.5\" y1=\"5.5\" y2=\"11\"><stop stop-color=\"#F94543\"></stop><stop offset=\"1\" stop-color=\"#F94543\" stop-opacity=\"0\"></stop></linearGradient><linearGradient gradientUnits=\"userSpaceOnUse\" id=\"lobe-icons-gemini-2-_R_0_\" x1=\"3.5\" x2=\"17.5\" y1=\"13.5\" y2=\"12\"><stop stop-color=\"#FABC12\"></stop><stop offset=\".46\" stop-color=\"#FABC12\" stop-opacity=\"0\"></stop></linearGradient></defs></svg>","anthropic":"<svg viewBox=\"0 0 24 24\" xmlns=\"http://www.w3.org/2000/svg\"><path d=\"M4.709 15.955l4.72-2.647.08-.23-.08-.128H9.2l-.79-.048-2.698-.073-2.339-.097-2.266-.122-.571-.121L0 11.784l.055-.352.48-.321.686.06 1.52.103 2.278.158 1.652.097 2.449.255h.389l.055-.157-.134-.098-.103-.097-2.358-1.596-2.552-1.688-1.336-.972-.724-.491-.364-.462-.158-1.008.656-.722.881.06.225.061.893.686 1.908 1.476 2.491 1.833.365.304.145-.103.019-.073-.164-.274-1.355-2.446-1.446-2.49-.644-1.032-.17-.619a2.97 2.97 0 01-.104-.729L6.283.134 6.696 0l.996.134.42.364.62 1.414 1.002 2.229 1.555 3.03.456.898.243.832.091.255h.158V9.01l.128-1.706.237-2.095.23-2.695.08-.76.376-.91.747-.492.584.28.48.685-.067.444-.286 1.851-.559 2.903-.364 1.942h.212l.243-.242.985-1.306 1.652-2.064.73-.82.85-.904.547-.431h1.033l.76 1.129-.34 1.166-1.064 1.347-.881 1.142-1.264 1.7-.79 1.36.073.11.188-.02 2.856-.606 1.543-.28 1.841-.315.833.388.091.395-.328.807-1.969.486-2.309.462-3.439.813-.042.03.049.061 1.549.146.662.036h1.622l3.02.225.79.522.474.638-.079.485-1.215.62-1.64-.389-3.829-.91-1.312-.329h-.182v.11l1.093 1.068 2.006 1.81 2.509 2.33.127.578-.322.455-.34-.049-2.205-1.657-.851-.747-1.926-1.62h-.128v.17l.444.649 2.345 3.521.122 1.08-.17.353-.608.213-.668-.122-1.374-1.925-1.415-2.167-1.143-1.943-.14.08-.674 7.254-.316.37-.729.28-.607-.461-.322-.747.322-1.476.389-1.924.315-1.53.286-1.9.17-.632-.012-.042-.14.018-1.434 1.967-2.18 2.945-1.726 1.845-.414.164-.717-.37.067-.662.401-.589 2.388-3.036 1.44-1.882.93-1.086-.006-.158h-.055L4.132 18.56l-1.13.146-.487-.456.061-.746.231-.243 1.908-1.312-.006.006z\" fill=\"#D97757\" fill-rule=\"nonzero\"></path></svg>","deepseek":"<svg viewBox=\"0 0 24 24\" xmlns=\"http://www.w3.org/2000/svg\"><path d=\"M23.748 4.482c-.254-.124-.364.113-.512.234-.051.039-.094.09-.137.136-.372.397-.806.657-1.373.626-.829-.046-1.537.214-2.163.848-.133-.782-.575-1.248-1.247-1.548-.352-.156-.708-.311-.955-.65-.172-.241-.219-.51-.305-.774-.055-.16-.11-.323-.293-.35-.2-.031-.278.136-.356.276-.313.572-.434 1.202-.422 1.84.027 1.436.633 2.58 1.838 3.393.137.093.172.187.129.323-.082.28-.18.552-.266.833-.055.179-.137.217-.329.14a5.526 5.526 0 01-1.736-1.18c-.857-.828-1.631-1.742-2.597-2.458a11.365 11.365 0 00-.689-.471c-.985-.957.13-1.743.388-1.836.27-.098.093-.432-.779-.428-.872.004-1.67.295-2.687.684a3.055 3.055 0 01-.465.137 9.597 9.597 0 00-2.883-.102c-1.885.21-3.39 1.102-4.497 2.623C.082 8.606-.231 10.684.152 12.85c.403 2.284 1.569 4.175 3.36 5.653 1.858 1.533 3.997 2.284 6.438 2.14 1.482-.085 3.133-.284 4.994-1.86.47.234.962.327 1.78.397.63.059 1.236-.03 1.705-.128.735-.156.684-.837.419-.961-2.155-1.004-1.682-.595-2.113-.926 1.096-1.296 2.746-2.642 3.392-7.003.05-.347.007-.565 0-.845-.004-.17.035-.237.23-.256a4.173 4.173 0 001.545-.475c1.396-.763 1.96-2.015 2.093-3.517.02-.23-.004-.467-.247-.588zM11.581 18c-2.089-1.642-3.102-2.183-3.52-2.16-.392.024-.321.471-.235.763.09.288.207.486.371.739.114.167.192.416-.113.603-.673.416-1.842-.14-1.897-.167-1.361-.802-2.5-1.86-3.301-3.307-.774-1.393-1.224-2.887-1.298-4.482-.02-.386.093-.522.477-.592a4.696 4.696 0 011.529-.039c2.132.312 3.946 1.265 5.468 2.774.868.86 1.525 1.887 2.202 2.891.72 1.066 1.494 2.082 2.48 2.914.348.292.625.514.891.677-.802.09-2.14.11-3.054-.614zm1-6.44a.306.306 0 01.415-.287.302.302 0 01.2.288.306.306 0 01-.31.307.303.303 0 01-.304-.308zm3.11 1.596c-.2.081-.399.151-.59.16a1.245 1.245 0 01-.798-.254c-.274-.23-.47-.358-.552-.758a1.73 1.73 0 01.016-.588c.07-.327-.008-.537-.239-.727-.187-.156-.426-.199-.688-.199a.559.559 0 01-.254-.078c-.11-.054-.2-.19-.114-.358.028-.054.16-.186.192-.21.356-.202.767-.136 1.146.016.352.144.618.408 1.001.782.391.451.462.576.685.914.176.265.336.537.445.848.067.195-.019.354-.25.452z\" fill=\"#4D6BFE\"></path></svg>","openai":"<svg fill=\"currentColor\" fill-rule=\"evenodd\" viewBox=\"0 0 24 24\" xmlns=\"http://www.w3.org/2000/svg\"><path d=\"M9.205 8.658v-2.26c0-.19.072-.333.238-.428l4.543-2.616c.619-.357 1.356-.523 2.117-.523 2.854 0 4.662 2.212 4.662 4.566 0 .167 0 .357-.024.547l-4.71-2.759a.797.797 0 00-.856 0l-5.97 3.473zm10.609 8.8V12.06c0-.333-.143-.57-.429-.737l-5.97-3.473 1.95-1.118a.433.433 0 01.476 0l4.543 2.617c1.309.76 2.189 2.378 2.189 3.948 0 1.808-1.07 3.473-2.76 4.163zM7.802 12.703l-1.95-1.142c-.167-.095-.239-.238-.239-.428V5.899c0-2.545 1.95-4.472 4.591-4.472 1 0 1.927.333 2.712.928L8.23 5.067c-.285.166-.428.404-.428.737v6.898zM12 15.128l-2.795-1.57v-3.33L12 8.658l2.795 1.57v3.33L12 15.128zm1.796 7.23c-1 0-1.927-.332-2.712-.927l4.686-2.712c.285-.166.428-.404.428-.737v-6.898l1.974 1.142c.167.095.238.238.238.428v5.233c0 2.545-1.974 4.472-4.614 4.472zm-5.637-5.303l-4.544-2.617c-1.308-.761-2.188-2.378-2.188-3.948A4.482 4.482 0 014.21 6.327v5.423c0 .333.143.571.428.738l5.947 3.449-1.95 1.118a.432.432 0 01-.476 0zm-.262 3.9c-2.688 0-4.662-2.021-4.662-4.519 0-.19.024-.38.047-.57l4.686 2.71c.286.167.571.167.856 0l5.97-3.448v2.26c0 .19-.07.333-.237.428l-4.543 2.616c-.619.357-1.356.523-2.117.523zm5.899 2.83a5.947 5.947 0 005.827-4.756C22.287 18.339 24 15.84 24 13.296c0-1.665-.713-3.282-1.998-4.448.119-.5.19-.999.19-1.498 0-3.401-2.759-5.947-5.946-5.947-.642 0-1.26.095-1.88.31A5.962 5.962 0 0010.205 0a5.947 5.947 0 00-5.827 4.757C1.713 5.447 0 7.945 0 10.49c0 1.666.713 3.283 1.998 4.448-.119.5-.19 1-.19 1.499 0 3.401 2.759 5.946 5.946 5.946.642 0 1.26-.095 1.88-.309a5.96 5.96 0 004.162 1.713z\"></path></svg>","zai":"<svg fill=\"currentColor\" fill-rule=\"evenodd\" viewBox=\"0 0 24 24\" xmlns=\"http://www.w3.org/2000/svg\"><path d=\"M12.105 2L9.927 4.953H.653L2.83 2h9.276zM23.254 19.048L21.078 22h-9.242l2.174-2.952h9.244zM24 2L9.264 22H0L14.736 2H24z\"></path></svg>","minimax":"<svg viewBox=\"0 0 24 24\" xmlns=\"http://www.w3.org/2000/svg\"><defs><linearGradient id=\"lobe-icons-minimax-_R_0_\" x1=\"0%\" x2=\"100.182%\" y1=\"50.057%\" y2=\"50.057%\"><stop offset=\"0%\" stop-color=\"#E2167E\"></stop><stop offset=\"100%\" stop-color=\"#FE603C\"></stop></linearGradient></defs><path d=\"M16.278 2c1.156 0 2.093.927 2.093 2.07v12.501a.74.74 0 00.744.709.74.74 0 00.743-.709V9.099a2.06 2.06 0 012.071-2.049A2.06 2.06 0 0124 9.1v6.561a.649.649 0 01-.652.645.649.649 0 01-.653-.645V9.1a.762.762 0 00-.766-.758.762.762 0 00-.766.758v7.472a2.037 2.037 0 01-2.048 2.026 2.037 2.037 0 01-2.048-2.026v-12.5a.785.785 0 00-.788-.753.785.785 0 00-.789.752l-.001 15.904A2.037 2.037 0 0113.441 22a2.037 2.037 0 01-2.048-2.026V18.04c0-.356.292-.645.652-.645.36 0 .652.289.652.645v1.934c0 .263.142.506.372.638.23.131.514.131.744 0a.734.734 0 00.372-.638V4.07c0-1.143.937-2.07 2.093-2.07zm-5.674 0c1.156 0 2.093.927 2.093 2.07v11.523a.648.648 0 01-.652.645.648.648 0 01-.652-.645V4.07a.785.785 0 00-.789-.78.785.785 0 00-.789.78v14.013a2.06 2.06 0 01-2.07 2.048 2.06 2.06 0 01-2.071-2.048V9.1a.762.762 0 00-.766-.758.762.762 0 00-.766.758v3.8a2.06 2.06 0 01-2.071 2.049A2.06 2.06 0 010 12.9v-1.378c0-.357.292-.646.652-.646.36 0 .653.29.653.646V12.9c0 .418.343.757.766.757s.766-.339.766-.757V9.099a2.06 2.06 0 012.07-2.048 2.06 2.06 0 012.071 2.048v8.984c0 .419.343.758.767.758.423 0 .766-.339.766-.758V4.07c0-1.143.937-2.07 2.093-2.07z\" fill=\"url(#lobe-icons-minimax-_R_0_)\" fill-rule=\"nonzero\"></path></svg>","moonshot":"<svg fill=\"currentColor\" fill-rule=\"evenodd\" viewBox=\"0 0 24 24\" xmlns=\"http://www.w3.org/2000/svg\"><path d=\"M1.052 16.916l9.539 2.552a21.007 21.007 0 00.06 2.033l5.956 1.593a11.997 11.997 0 01-5.586.865l-.18-.016-.044-.004-.084-.009-.094-.01a11.605 11.605 0 01-.157-.02l-.107-.014-.11-.016a11.962 11.962 0 01-.32-.051l-.042-.008-.075-.013-.107-.02-.07-.015-.093-.019-.075-.016-.095-.02-.097-.023-.094-.022-.068-.017-.088-.022-.09-.024-.095-.025-.082-.023-.109-.03-.062-.02-.084-.025-.093-.028-.105-.034-.058-.019-.08-.026-.09-.031-.066-.024a6.293 6.293 0 01-.044-.015l-.068-.025-.101-.037-.057-.022-.08-.03-.087-.035-.088-.035-.079-.032-.095-.04-.063-.028-.063-.027a5.655 5.655 0 01-.041-.018l-.066-.03-.103-.047-.052-.024-.096-.046-.062-.03-.084-.04-.086-.044-.093-.047-.052-.027-.103-.055-.057-.03-.058-.032a6.49 6.49 0 01-.046-.026l-.094-.053-.06-.034-.051-.03-.072-.041-.082-.05-.093-.056-.052-.032-.084-.053-.061-.039-.079-.05-.07-.047-.053-.035a7.785 7.785 0 01-.054-.036l-.044-.03-.044-.03a6.066 6.066 0 01-.04-.028l-.057-.04-.076-.054-.069-.05-.074-.054-.056-.042-.076-.057-.076-.059-.086-.067-.045-.035-.064-.052-.074-.06-.089-.073-.046-.039-.046-.039a7.516 7.516 0 01-.043-.037l-.045-.04-.061-.053-.07-.062-.068-.06-.062-.058-.067-.062-.053-.05-.088-.084a13.28 13.28 0 01-.099-.097l-.029-.028-.041-.042-.069-.07-.05-.051-.05-.053a6.457 6.457 0 01-.168-.179l-.08-.088-.062-.07-.071-.08-.042-.049-.053-.062-.058-.068-.046-.056a7.175 7.175 0 01-.027-.033l-.045-.055-.066-.082-.041-.052-.05-.064-.02-.025a11.99 11.99 0 01-1.44-2.402zm-1.02-5.794l11.353 3.037a20.468 20.468 0 00-.469 2.011l10.817 2.894a12.076 12.076 0 01-1.845 2.005L.657 15.923l-.016-.046-.035-.104a11.965 11.965 0 01-.05-.153l-.007-.023a11.896 11.896 0 01-.207-.741l-.03-.126-.018-.08-.021-.097-.018-.081-.018-.09-.017-.084-.018-.094c-.026-.141-.05-.283-.071-.426l-.017-.118-.011-.083-.013-.102a12.01 12.01 0 01-.019-.161l-.005-.047a12.12 12.12 0 01-.034-2.145zm1.593-5.15l11.948 3.196c-.368.605-.705 1.231-1.01 1.875l11.295 3.022c-.142.82-.368 1.612-.668 2.365l-11.55-3.09L.124 10.26l.015-.1.008-.049.01-.067.015-.087.018-.098c.026-.148.056-.295.088-.442l.028-.124.02-.085.024-.097c.022-.09.045-.18.07-.268l.028-.102.023-.083.03-.1.025-.082.03-.096.026-.082.031-.095a11.896 11.896 0 011.01-2.232zm4.442-4.4L17.352 4.59a20.77 20.77 0 00-1.688 1.721l7.823 2.093c.267.852.442 1.744.513 2.665L2.106 5.213l.045-.065.027-.04.04-.055.046-.065.055-.076.054-.072.064-.086.05-.065.057-.073.055-.07.06-.074.055-.069.065-.077.054-.066.066-.077.053-.06.072-.082.053-.06.067-.074.054-.058.073-.078.058-.06.063-.067.168-.17.1-.098.059-.056.076-.071a12.084 12.084 0 012.272-1.677zM12.017 0h.097l.082.001.069.001.054.002.068.002.046.001.076.003.047.002.06.003.054.002.087.005.105.007.144.011.088.007.044.004.077.008.082.008.047.005.102.012.05.006.108.014.081.01.042.006.065.01.207.032.07.012.065.011.14.026.092.018.11.022.046.01.075.016.041.01L14.7.3l.042.01.065.015.049.012.071.017.096.024.112.03.113.03.113.032.05.015.07.02.078.024.073.023.05.016.05.016.076.025.099.033.102.036.048.017.064.023.093.034.11.041.116.045.1.04.047.02.06.024.041.018.063.026.04.018.057.025.11.048.1.046.074.035.075.036.06.028.092.046.091.045.102.052.053.028.049.026.046.024.06.033.041.022.052.029.088.05.106.06.087.051.057.034.053.032.096.059.088.055.098.062.036.024.064.041.084.056.04.027.062.042.062.043.023.017c.054.037.108.075.161.114l.083.06.065.048.056.043.086.065.082.064.04.03.05.041.086.069.079.065.085.071c.712.6 1.353 1.283 1.909 2.031L7.222.994l.062-.027.065-.028.081-.034.086-.035c.113-.045.227-.09.341-.131l.096-.035.093-.033.084-.03.096-.031c.087-.03.176-.058.264-.085l.091-.027.086-.025.102-.03.085-.023.1-.026L9.04.37l.09-.023.091-.022.095-.022.09-.02.098-.021.091-.02.095-.018.092-.018.1-.018.091-.016.098-.017.092-.014.097-.015.092-.013.102-.013.091-.012.105-.012.09-.01.105-.01c.093-.01.186-.018.28-.024l.106-.008.09-.005.11-.006.093-.004.1-.004.097-.002.099-.002.197-.002z\"></path></svg>","stepfun":"<svg viewBox=\"0 0 24 24\" xmlns=\"http://www.w3.org/2000/svg\"><path d=\"M22.012 0h1.032v.927H24v.968h-.956V3.78h-1.032V1.896h-1.878v-.97h1.878V0zM2.6 12.371V1.87h.969v10.502h-.97zm10.423.66h10.95v.918h-6.208v9.579h-4.742V13.03zM5.629 3.333v12.356H0v4.51h10.386V8L20.859 8l-.003-4.668-15.227.001z\" fill=\"url(#lobe-icons-stepfun-_R_0_)\" fill-rule=\"evenodd\"></path><defs><linearGradient gradientUnits=\"userSpaceOnUse\" id=\"lobe-icons-stepfun-_R_0_\" x1=\"1.646\" x2=\"18.342\" y1=\"1.916\" y2=\"22.091\"><stop stop-color=\"#01A9FF\"></stop><stop offset=\"1\" stop-color=\"#0160FF\"></stop></linearGradient></defs></svg>","alibaba":"<svg viewBox=\"0 0 24 24\" xmlns=\"http://www.w3.org/2000/svg\"><path d=\"M19.713 2.825h-5.907c0-.251-.066-.503-.196-.728L12.819.728A1.46 1.46 0 0 0 11.559 0h-1.58c-.52 0-1 .275-1.26.728l-2.42 4.19a1.45 1.45 0 0 0 0 1.453l.791 1.37c.26.448.74.727 1.26.727h11.36c.52 0 1-.275 1.26-.728l.79-1.37a1.45 1.45 0 0 0 0-1.451l-.79-1.37a1.46 1.46 0 0 0-1.26-.728zM.195 9.905l2.951 5.115a1.46 1.46 0 0 0-.531.531l-.791 1.37a1.45 1.45 0 0 0 0 1.452l.79 1.37c.26.448.74.727 1.26.727h4.84c.52 0 1-.275 1.26-.728l.79-1.37a1.45 1.45 0 0 0 0-1.451L5.086 7.083a1.46 1.46 0 0 0-1.26-.728h-1.58c-.52 0-1 .276-1.26.728l-.79 1.37a1.45 1.45 0 0 0 0 1.452m15.888 13.367 2.951-5.115c.217.125.469.196.728.196h1.582c.52 0 1-.275 1.26-.728l.79-1.37a1.45 1.45 0 0 0 0-1.451l-2.42-4.191a1.46 1.46 0 0 0-1.259-.728h-1.582c-.52 0-1 .276-1.259.728l-5.678 9.838a1.45 1.45 0 0 0 0 1.452l.79 1.37c.26.448.74.727 1.26.727h1.582c.52 0 1-.275 1.26-.728z\" fill=\"#082dff\"></path></svg>","bytedance":"<svg viewBox=\"0 0 24 24\" xmlns=\"http://www.w3.org/2000/svg\"><path d=\"M5.31 15.756c.172-3.75 1.883-5.999 2.549-6.739-3.26 2.058-5.425 5.658-6.358 8.308v1.12C1.501 21.513 4.226 24 7.59 24a6.59 6.59 0 002.2-.375c.353-.12.7-.248 1.039-.378.913-.899 1.65-1.91 2.243-2.992-4.877 2.431-7.974.072-7.763-4.5l.002.001z\" fill=\"#1E37FC\"></path><path d=\"M22.57 10.283c-1.212-.901-4.109-2.404-7.397-2.8.295 3.792.093 8.766-2.1 12.773a12.782 12.782 0 01-2.244 2.992c3.764-1.448 6.746-3.457 8.596-5.219 2.82-2.683 3.353-5.178 3.361-6.66a2.737 2.737 0 00-.216-1.084v-.002z\" fill=\"#37E1BE\"></path><path d=\"M14.303 1.867C12.955.7 11.248 0 9.39 0 7.532 0 5.883.677 4.545 1.807 2.791 3.29 1.627 5.557 1.5 8.125v9.201c.932-2.65 3.097-6.25 6.357-8.307.5-.318 1.025-.595 1.569-.829 1.883-.801 3.878-.932 5.746-.706-.222-2.83-.718-5.002-.87-5.617h.001z\" fill=\"#A569FF\"></path><path d=\"M17.305 4.961a199.47 199.47 0 01-1.08-1.094c-.202-.213-.398-.419-.586-.622l-1.333-1.378c.151.615.648 2.786.869 5.617 3.288.395 6.185 1.898 7.396 2.8-1.306-1.275-3.475-3.487-5.266-5.323z\" fill=\"#1E37FC\"></path></svg>","xiaomi":"<svg fill=\"currentColor\" fill-rule=\"evenodd\" viewBox=\"0 0 24 24\" xmlns=\"http://www.w3.org/2000/svg\"><path d=\"M.958 15.936a.459.459 0 01.459.44v2.729a.46.46 0 01-.918 0v-2.729a.459.459 0 01.459-.44zm4.814-2.035a.46.46 0 01.553.45v4.754a.458.458 0 11-.918 0V15.48L3.74 17.202a.462.462 0 01-.655.016.462.462 0 01-.065-.082L.628 14.67a.459.459 0 01.658-.637l2.124 2.187 2.127-2.188a.46.46 0 01.235-.13zm2.068.004a.46.46 0 01.458.445v4.755a.46.46 0 01-.458.458.459.459 0 01-.458-.458V14.35a.459.459 0 01.458-.445zm1.973 2.014a.46.46 0 01.46.457v2.729a.46.46 0 01-.784.324.46.46 0 01-.134-.324v-2.729a.46.46 0 01.458-.458zm.002-2.045a.458.458 0 01.328.157l2.127 2.19 2.125-2.19a.459.459 0 01.784.318v4.756a.46.46 0 01-.455.458.46.46 0 01-.458-.458V15.48l-1.667 1.723a.46.46 0 01-.65.008l-.005-.005c0-.002-.002-.002-.004-.003l-2.455-2.534a.46.46 0 01-.008-.667.461.461 0 01.338-.128zm6.797 1.206a.46.46 0 01.53.651A1.966 1.966 0 0019.81 18.4a.462.462 0 01.623.18.46.46 0 01-.181.624 2.863 2.863 0 01-1.38.353l-.142-.004a2.88 2.88 0 01-2.393-4.263.461.461 0 01.274-.21zm.864-.931a2.884 2.884 0 013.915 3.914.46.46 0 01-.402.24l-.057-.004a.458.458 0 01-.164-.055.46.46 0 01-.182-.622 1.967 1.967 0 00-2.669-2.67.459.459 0 11-.441-.803zM9.59 6.368c1.481 0 1.696 1.202 1.696 1.654v2.648h-.917v-.432c-.26.346-.792.535-1.36.535-.133 0-1.289-.03-1.384-1.136-.082-.932.675-1.61 2.053-1.61h.691c0-.563-.367-.886-.983-.886-.44.013-.864.174-1.2.458l-.36-.664c.484-.379 1.012-.567 1.764-.567zm4.427.1c1.263 0 2.082.97 2.083 2.15 0 1.181-.824 2.154-2.083 2.154-1.26 0-2.084-.972-2.084-2.152 0-1.18.82-2.153 2.084-2.153zm6.801.015c.68 0 1.202.465 1.197 1.548v2.642H21.1V8.29c0-.312-.002-.98-.63-.98s-.628.667-.628.838v2.524h-.89V8.148c0-.17-.001-.838-.63-.838-.628 0-.628.668-.628.98v2.383h-.917v-4.03h.917V7a1.22 1.22 0 01.947-.516c.398 0 .76.193.982.686a1.321 1.321 0 011.195-.686zm-18.093.872l1.457-1.772H5.32L3.311 8.07l2.14 2.602H4.24L2.725 8.796 1.21 10.672H0L2.138 8.07.13 5.583h1.138l1.458 1.772zm4.149 3.317h-.916V6.644h.916v4.028zm16.99 0h-.916V6.644h.916v4.028zM9.925 8.71c-1.055 0-1.359.412-1.326.742.032.329.324.537.757.537a1.013 1.013 0 001.014-.968l.002-.31h-.447zM14.018 7.3c-.663 0-1.184.487-1.184 1.32 0 .832.52 1.32 1.184 1.32.662 0 1.182-.49 1.182-1.32 0-.832-.52-1.32-1.182-1.32zM6.417 5.001a.568.568 0 01.587.582.588.588 0 01-1.175 0A.57.57 0 016.417 5zm16.991 0a.57.57 0 01.592.582.588.588 0 01-1.174 0 .57.57 0 01.357-.542.572.572 0 01.225-.04z\"></path></svg>","baidu":"<svg viewBox=\"0 0 24 24\" xmlns=\"http://www.w3.org/2000/svg\"><path d=\"M8.859 11.735c1.017-1.71 4.059-3.083 6.202.286 1.579 2.284 4.284 4.397 4.284 4.397s2.027 1.601.73 4.684c-1.24 2.956-5.64 1.607-6.005 1.49l-.024-.009s-1.746-.568-3.776-.112c-2.026.458-3.773.286-3.773.286l-.045-.001c-.328-.01-2.38-.187-3.001-2.968-.675-3.028 2.365-4.687 2.592-4.968.226-.288 1.802-1.37 2.816-3.085zm.986 1.738v2.032h-1.64s-1.64.138-2.213 2.014c-.2 1.252.177 1.99.242 2.148.067.157.596 1.073 1.927 1.342h3.078v-7.514l-1.394-.022zm3.588 2.191l-1.44.024v3.956s.064.985 1.44 1.344h3.541v-5.3h-1.528v3.979h-1.46s-.466-.068-.553-.447v-3.556zM9.82 16.715v3.06H8.58s-.863-.045-1.126-1.049c-.136-.445.02-.959.088-1.16.063-.203.353-.671.951-.85H9.82zm9.525-9.036c2.086 0 2.646 2.06 2.646 2.742 0 .688.284 3.597-2.309 3.655-2.595.057-2.704-1.77-2.704-3.08 0-1.374.277-3.317 2.367-3.317zM4.24 6.08c1.523-.135 2.645 1.55 2.762 2.513.07.625.393 3.486-1.975 4-2.364.515-3.244-2.249-2.984-3.544 0 0 .28-2.797 2.197-2.969zm8.847-1.483c.14-1.31 1.69-3.316 2.931-3.028 1.236.285 2.367 1.944 2.137 3.37-.224 1.428-1.345 3.313-3.095 3.082-1.748-.226-2.143-1.823-1.973-3.424zM9.425 1c1.307 0 2.364 1.519 2.364 3.398 0 1.879-1.057 3.4-2.364 3.4s-2.367-1.521-2.367-3.4C7.058 2.518 8.118 1 9.425 1z\" fill=\"#2932E1\" fill-rule=\"nonzero\"></path></svg>"}
    const zh = {
      account: '概览', keys: '密钥', models: '模型', media: '多媒体', network: '网络',
      site: '官网', siteHint: '探索更多模型与平台服务', docs: '接入文档', pricing: '模型广场', register: '获取密钥', wallet: '充值',
      refresh: '刷新', refreshAll: '刷新模型与额度', retry: '重新加载', wait: '正在处理…', failed: '无法连接插件，请检查插件状态。',
      saved: '已保存', refreshed: '已刷新', probed: '测速完成', active: '使用中', use: '切换', remove: '删除', confirm: '确认删除', cancel: '取消',
      removeHelp: '将同时移除该密钥的模型设置，此操作无法撤销。', removeActive: '删除后将停止使用此密钥，不会自动切换。',
      add: '验证并使用', addKey: '添加密钥', label: '备注名', optional: '可选', keyHelp: '仅在所选线路验证。密钥保存在 DSH 凭据服务中。',
      keysTitle: 'API 密钥', keysHelp: '管理用于模型调用和用量查询的密钥。切换后只使用当前选中的密钥，不会自动轮换。',
      start: '连接你的第一个密钥', welcome: '验证后即可查看额度，选择要在对话中使用的模型。', choose: '选择要使用的密钥',
      chooseHelp: '选择已保存的密钥后，载入对应的模型和额度。', noKey: '未选择密钥', stored: '已保存的密钥',
      used: '已用额度', available: '可用额度', unlimited: '不限额', expires: '有效期至', units: '额度单位',
      updated: '上次刷新', noQuota: '线路未返回额度，已载入的模型仍可使用。', quotaUnknown: '暂不可用',
      connection: '当前配置', current: '接入线路', currentKey: '当前密钥', count: '对话模型', enabled: '已启用', disabled: '未启用',
      search: '搜索模型或厂商', all: '所有厂商', status: '全部状态', clear: '清除筛选', empty: '没有符合条件的模型',
      noChat: '当前密钥没有可用的对话模型。请核对密钥权限或刷新目录。', enable: '启用', matches: '匹配',
      auto: '自动', manual: '手动固定', protocol: '调用协议', input: '媒体输入', text: '文本', image: '图片', audio: '音频', video: '视频',
      reset: '还原推荐输入', resetLimits: '恢复默认值', context: '上下文窗口', effort: '推理强度', default: '模型默认', save: '保存参数', custom: '已自定义', details: '模型设置',
      autoSave: '思考强度修改即时保存；上下文和最大输出点击“保存参数”后生效。', unavailable: '当前不可用，请改选或关闭', restore: '重新启用',
      help: '设置说明', scope: '每个模型独立保存设置。自动模式使用目录建议的协议，手动固定后只用该协议。所有对话模型默认支持图片输入；上下文窗口和最大输出默认采用官方值，也可按模型覆盖。',
      vendorGroup: '厂商分类', allModels: '全部', other: '其他', selectAll: '全选', clearSelection: '清空', clearSearch: '清除搜索',
      backModels: '返回模型列表', modelListHint: '点击任意模型进入设置', protocolHelp: '自动模式使用目录建议的协议；手动固定后不会切换，实际调用只走所选协议。',
      resolvedAs: '实际调用', advancedTitle: '参数与默认值', modelOn: '会出现在会话的模型选择器中。', modelOff: '当前不会出现在会话的模型选择器中。',
      officialDefaults: '留空使用模型官方默认值；修改只对当前模型生效。', maxOutput: '最大输出',
      consent: '仅在模型确实支持时勾选。所选附件会发往当前线路；音视频仅取最新用户消息。各协议分别保存。',
      unsupported: '当前协议无法发送：', mediaTitle: '生成工具', mediaHelp: '选择默认模型即开启对应工具。生成可能计费，选择“关闭”可停用。',
      imageTask: '图片生成与编辑', videoTask: '视频生成', imageHint: '根据描述生成图片，或编辑参考图。', videoHint: '根据描述生成视频，完成后保存到工作区。',
      off: '关闭', noMedia: '当前密钥没有可用的此类生成模型。', inputTitle: '让对话模型读取附件', inputHelp: '图片、音频和视频输入需在各模型的设置中单独开启。',
      editModels: '管理模型', direct: '直连', primary: '主站', cf: 'CF 加速', connect: '切换线路', test: '测试当前线路', networkHelp: '切换后将通过新线路读取当前密钥的模型和额度，不会自动切换。代理沿用 DSH 设置。',
      latency: '模型目录响应', notTested: '未测试', currentLine: '当前线路', routes: '选择接入线路', verifyFirst: '选择密钥后可测试当前线路。',
      networkTitle: '线路测速', networkSubtitle: '同时比较三个站点的响应时间，也可以单独测试任意线路。测速不会消耗额度，也不会切换当前线路。',
      testAll: '测试全部线路', testOne: '测试此线路', testing: '正在测速…', probedAt: '测速时间',
      timeout: '请求超时', unreachable: '无法连接', badResponse: '响应异常', badStatus: 'HTTP 错误',
      probeNote: '响应时间是插件所在设备访问各站公开状态接口的耗时，不含模型推理，会受到当前网络与代理影响。',
    }
    const en = {
      account: 'Overview', keys: 'Keys', models: 'Models', media: 'Media', network: 'Network',
      site: 'Website', siteHint: 'Explore models and platform services', docs: 'Docs', pricing: 'Models', register: 'Get an API key', wallet: 'Top up',
      refresh: 'Refresh', refreshAll: 'Refresh models and quota', retry: 'Reload', wait: 'Working…', failed: 'Could not reach the plugin. Check its status.',
      saved: 'Saved', refreshed: 'Refreshed', probed: 'Latency test complete', active: 'In use', use: 'Switch', remove: 'Remove', confirm: 'Confirm removal', cancel: 'Cancel',
      removeHelp: 'The model settings for this key will also be removed. This cannot be undone.', removeActive: 'No other key will be selected automatically.',
      add: 'Verify and use', addKey: 'Add a key', label: 'Label', optional: 'Optional', keyHelp: 'Verified at the selected gateway and saved in DSH credentials.',
      keysTitle: 'API keys', keysHelp: 'Manage keys for model calls and usage checks. Only the selected key is used; keys never rotate automatically.',
      start: 'Connect your first key', welcome: 'Verify your key to view your balance and choose models for chat.', choose: 'Choose a saved key',
      chooseHelp: 'Select a key to load its models and quota.', noKey: 'No key selected', stored: 'Saved keys',
      used: 'Used', available: 'Available balance', unlimited: 'Unlimited', expires: 'Expires', units: 'quota units',
      updated: 'Last refreshed', noQuota: 'The gateway did not report a balance. Loaded models are still available.', quotaUnknown: 'Unavailable',
      connection: 'Current setup', current: 'Gateway', currentKey: 'Active key', count: 'Chat models', enabled: 'Enabled', disabled: 'Disabled',
      search: 'Find a model or vendor', all: 'All vendors', status: 'All states', clear: 'Clear filters', empty: 'No matching models',
      noChat: 'No chat models for this key. Check key permissions or refresh the catalog.', enable: 'Enable', matches: 'Matches',
      auto: 'Auto', manual: 'Pinned', protocol: 'Protocol', input: 'Media inputs', text: 'Text', image: 'Image', audio: 'Audio', video: 'Video',
      reset: 'Restore suggested inputs', resetLimits: 'Restore defaults', context: 'Context window', effort: 'Reasoning effort', default: 'Model default', save: 'Save limits', custom: 'Custom', details: 'Model settings',
      autoSave: 'Reasoning effort changes are saved immediately. Click “Save limits” for context window and max output.', unavailable: 'Unavailable, choose another model or turn off', restore: 'Re-enable',
      help: 'Settings help', scope: 'Each model saves its own settings. Auto uses the protocol suggested by the catalog. A pinned protocol never switches. All chat models support image input; context window and max output use official values unless overridden for this model.',
      vendorGroup: 'Vendors', allModels: 'All', other: 'Other', selectAll: 'Select all', clearSelection: 'Clear', clearSearch: 'Clear search',
      backModels: 'Back to models', modelListHint: 'Select a model to edit its settings', protocolHelp: 'Auto uses the protocol suggested by the catalog. Pinning locks this model to the selected protocol; calls never switch automatically.',
      resolvedAs: 'Active protocol', advancedTitle: 'Parameters and defaults', modelOn: 'Shown in the session model picker.', modelOff: 'Hidden from the session model picker.',
      officialDefaults: 'Leave blank to use the model’s official defaults. Overrides apply to this model only.', maxOutput: 'Max output',
      consent: 'Only enable inputs the model supports. Selected attachments go to the gateway. Audio and video use only the latest user message. Choices are saved per protocol.',
      unsupported: 'Not supported by this protocol: ', mediaTitle: 'Generation tools', mediaHelp: 'Choosing a default model enables a tool. Generation may incur charges. Select Off to disable it.',
      imageTask: 'Image generation and editing', videoTask: 'Video generation', imageHint: 'Generate images from text or edit reference images.', videoHint: 'Generate videos and save them in the workspace.',
      off: 'Off', noMedia: 'This key has no available models for this tool.', inputTitle: 'Attachments in chat', inputHelp: 'Enable image, audio and video inputs separately in each model’s settings.',
      editModels: 'Manage models', direct: 'Direct', primary: 'Primary', cf: 'CF acceleration', connect: 'Switch gateway', test: 'Test this gateway', networkHelp: 'Switching reloads models and quota with the current key. Gateways never switch automatically. DSH proxy settings apply.',
      latency: 'Catalog response', notTested: 'Not tested', currentLine: 'Selected gateway', routes: 'Choose a gateway', verifyFirst: 'Choose a key to test this gateway.',
      networkTitle: 'Gateway latency', networkSubtitle: 'Compare all three gateways at once, or test any one on its own. Testing uses no quota and never switches the selected gateway.',
      testAll: 'Test all gateways', testOne: 'Test this gateway', testing: 'Testing…', probedAt: 'Tested',
      timeout: 'Timed out', unreachable: 'Could not connect', badResponse: 'Invalid response', badStatus: 'HTTP error',
      probeNote: 'Response time measures the public status endpoint from the device running the plugin, not model inference. It is affected by your current network and proxy.',
    }

    const paths = {
      account: 'M3 4h7v7H3zM14 4h7v4h-7zM3 15h7v5H3zM14 12h7v8h-7z',
      keys: 'M14 13a6 6 0 1 0-3-3L3 18v3h4v-3h3v-2l3-3zM16.5 7.5h.01',
      models: 'm2 7 10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
      media: 'M4 4h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM8 9l5 3-5 3zM22 7v10',
      network: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM3 12h18M12 3c-5 5-5 13 0 18 5-5 5-13 0-18Z',
      refresh: 'M20 5v5h-5M4 19v-5h5M20 10a8.3 8.3 0 0 0-15-3M4 14a8.3 8.3 0 0 0 15 3',
      down: 'm6 9 6 6 6-6', right: 'm9 6 6 6-6 6', out: 'M6 18 18 6M7 6h11v11', plus: 'M5 12h14M12 5v14',
      search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6', check: 'm4 12 5 5L20 6',
      info: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 11v5M12 7.5v.1',
      trash: 'M3 6h18M9 6V3h6v3m-9 0 1 15h10l1-15M10 10v7m4-7v7',
      image: 'M5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 2-2ZM3 17l6-6 4 4 3-3 5 5M15 8h.1',
      video: 'M4 5h10q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V7q0-2 2-2ZM16 10l6-4v12l-6-4',
      pulse: 'M2 12h5l3-8 4 16 3-8h5', shield: 'M12 2 4 5v6q0 7 8 11 8-4 8-11V5zM8.5 11.5l2.5 2.5 4.5-5',
      back: 'm15 18-6-6 6-6', close: 'M18 6 6 18M6 6l12 12', sliders: 'M4 6h16M4 12h16M4 18h16M8 4v4m8 2v4m6-6v4M11 16v4',
      checkCircle: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM8 12.3l2.6 2.6 5.2-5.5',
    }
    const icon = (name, size = 16, className = '') => h('svg', { className, width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
      strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }, h('path', { d: paths[name] }))
    function vendorLabel(name, t) { return name === 'Other' ? t('other') : (vendorNames[name] ?? name) }
    function VendorMark({ family }) {
      const key = vendorKeys[family]
      if (!key || !vendorArt[key]) return h('span', { className: 'vendorLogo vendorOther', 'aria-hidden': true }, icon('sliders', 16))
      return h('span', { className: `vendorLogo ${key}`, 'aria-hidden': true, dangerouslySetInnerHTML: { __html: vendorArt[key] } })
    }
    // The official MOSSBRIDGE mark, served by mossbridge.top/logo.svg.
    function Mark({ size = 40, className = '' }) {
      const uid = `mb-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`
      return h('svg', { className: `mark ${className}`.trim(), width: size, height: size, viewBox: '0 0 32 32', fill: 'none', 'aria-hidden': true },
        h('defs', null,
          h('linearGradient', { id: `${uid}-back`, x1: 0, y1: 0, x2: 1, y2: 1 }, h('stop', { offset: 0, stopColor: '#86EFAC' }), h('stop', { offset: 1, stopColor: '#14B8A6' })),
          h('linearGradient', { id: `${uid}-front`, x1: 0, y1: 0, x2: 1, y2: 1 }, h('stop', { offset: 0, stopColor: '#60A5FA' }), h('stop', { offset: 1, stopColor: '#7C3AED' }))),
        h('rect', { x: 3, y: 2.5, width: 20, height: 20, rx: 8, fill: `url(#${uid}-back)`, transform: 'rotate(-12 13 12.5)' }),
        h('g', { transform: 'rotate(8 18.5 19)' },
          h('rect', { x: 8.5, y: 9, width: 20, height: 20, rx: 8, fill: `url(#${uid}-front)`, fillOpacity: .94 }),
          h('path', { d: 'M13.5 25v-3a5 5 0 0 1 10 0v3', fill: 'none', stroke: '#FFFFFF', strokeWidth: 3.2, strokeLinecap: 'round' })))
    }

    const css = `
      .msb{--ink:var(--dsw-alias-label-primary);--muted:var(--dsw-alias-label-secondary);--line:var(--dsw-alias-border-l1);--edge:var(--dsw-alias-border-l2);
        --paper:var(--dsw-alias-bg-layer-1);--accent:var(--dsw-alias-brand-primary);--good:var(--dsw-alias-state-success-primary);--bad:var(--dsw-alias-state-error-primary);--warn:var(--dsw-alias-state-warn-primary);
        --wash:color-mix(in srgb,var(--ink) 3.5%,var(--paper));--tint:color-mix(in srgb,var(--accent) 9%,var(--paper));--hover:color-mix(in srgb,var(--ink) 5%,transparent);
        --brand-ribbon:linear-gradient(90deg,#86efac 0%,#14b8a6 26%,#60a5fa 64%,#7c3aed 100%);
        --soft-shadow:0 1px 2px rgba(0,0,0,.05),0 20px 42px -34px rgba(0,0,0,.26);
        container:msb / inline-size;width:100%;max-width:880px;min-width:0;margin-inline:auto;padding:2px 0 30px;color:var(--ink);font:inherit;font-size:14px;line-height:1.5;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
      .msb *,.msb *::before,.msb *::after{box-sizing:border-box}
      .msb :where(h2,h3,h4,p,form,fieldset,button,input,select){margin:0}
      .msb :where(h2,h3,h4,strong){color:inherit;font-weight:600;line-height:1.4}
      .msb h2{font-size:22px;letter-spacing:-.035em;font-weight:740}.msb h3{font-size:23px;font-weight:720;letter-spacing:-.035em}.msb h4{font-size:14px;font-weight:650}
      .msb small,.msb .sub{font-size:12px;line-height:1.5;color:var(--muted)}.msb p{font-size:13px;line-height:1.65;color:var(--muted);max-width:72ch}
      .msb svg{flex:none;display:block}.msb a{color:inherit;text-decoration:none}.msb a:hover{text-decoration:underline;text-underline-offset:3px}
      .msb :is(button,input,select){font:inherit;min-width:0;max-width:100%;color:inherit}.msb button{border:0;background:transparent;padding:0;text-align:inherit;cursor:pointer;line-height:1.4}
      .msb button:disabled,.msb select:disabled{cursor:default}.msb button[disabled]{opacity:.45}.msb :is(button,a,input,select):focus-visible,.msb .pick:focus-within{outline:2px solid var(--accent);outline-offset:2px}
      .msb fieldset{border:0;min-inline-size:0;padding:0}.msb .body{margin-top:22px}.msb .stack{display:grid;grid-template-columns:minmax(0,1fr);gap:24px}
      .msb .row,.msb .pair,.msb .tools,.msb .brand,.msb .brandLine,.msb .context,.msb .btn,.msb .badge,.msb .external,.msb .jump,.msb .entry,.msb .route,.msb .nav button{display:flex;align-items:center;gap:8px;min-width:0}
      .msb .pair{justify-content:space-between;gap:12px;flex-wrap:wrap}.msb .tools{flex-wrap:wrap}.msb .grow{min-width:0;flex:1}.msb .tight{display:grid;gap:4px;min-width:0}.msb .clip{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .msb .btn{display:inline-flex;justify-content:center;gap:6px;min-height:36px;border:1px solid var(--edge);border-radius:10px;font-size:13px;font-weight:600;line-height:1.3;padding:7px 14px;background:var(--paper);color:var(--ink);text-align:center;white-space:normal}
      .msb .btn:hover:enabled{background:var(--hover)}.msb .btn.solid{background:var(--ink);color:var(--paper);border-color:var(--ink);box-shadow:0 6px 16px -10px color-mix(in srgb,var(--ink) 55%,transparent)}.msb .btn.solid:hover:enabled{background:var(--ink);opacity:.86}
      .msb .btn.outline{box-shadow:0 1px 2px color-mix(in srgb,var(--ink) 5%,transparent)}.msb .btn.small{min-height:30px;padding:4px 10px;font-size:12px;border-radius:9px}
      .msb .btn.text{color:var(--muted);background:transparent;border-color:transparent;padding:5px 7px;min-height:30px}.msb .btn.text:hover:enabled{background:var(--hover);color:var(--ink)}
      .msb .btn.icon{min-width:34px;min-height:34px;padding:7px}.msb .btn.dangerText{color:var(--bad);border-color:color-mix(in srgb,var(--bad) 35%,var(--line));background:var(--paper)}
      .msb .external{font-size:12.5px;color:var(--muted);gap:3px;padding:2px}.msb .external:hover{color:var(--accent)}
      .msb .mark{filter:drop-shadow(0 2px 3px color-mix(in srgb,var(--ink) 10%,transparent))}
      .msb .shell{position:relative;isolation:isolate;overflow:hidden;border:1px solid #223957;border-radius:20px;color:#f8fafc;background:radial-gradient(76% 115% at 91% 6%,rgba(96,165,250,.36),transparent 56%),radial-gradient(76% 120% at 87% 105%,rgba(124,58,237,.32),transparent 58%),linear-gradient(130deg,#07111f 0%,#0b1d32 56%,#112744 100%);box-shadow:0 24px 48px -30px rgba(7,17,31,.72)}
      .msb .ribbon{position:relative;z-index:1;height:3px;background:var(--brand-ribbon)}
      .msb .headMain{display:flex;align-items:flex-start;justify-content:space-between;gap:14px;padding:19px 21px 0}
      .msb .brand{gap:12px;align-items:center}.msb .brandCopy{display:grid;gap:3px}.msb .brandLine{gap:8px;flex-wrap:wrap}.msb .brandLine h2{line-height:1.2}
      .msb .version{font-size:10.5px;font-weight:650;letter-spacing:.035em;line-height:1.4;padding:1px 7px;border:1px solid color-mix(in srgb,var(--accent) 18%,var(--line));border-radius:99px;color:var(--muted);background:color-mix(in srgb,var(--accent) 6%,var(--paper))}
      .msb .context{gap:5px 6px;flex-wrap:wrap;color:var(--muted);font-size:11.5px}.msb .context button{display:inline-flex;align-items:center;gap:4px;min-height:24px;padding:2px 8px;border:1px solid color-mix(in srgb,var(--line) 86%,transparent);border-radius:99px;color:var(--muted);background:color-mix(in srgb,var(--paper) 74%,transparent);max-width:240px}
      .msb .context button:hover{color:var(--accent);border-color:color-mix(in srgb,var(--accent) 30%,var(--line));background:var(--tint)}.msb .context .sep{display:none}.msb .mask{font-variant-numeric:tabular-nums;flex:none}.msb .mask:empty{display:none}
      .msb .refreshBtn{background:var(--paper);border-color:var(--line);border-radius:11px;box-shadow:0 1px 2px color-mix(in srgb,var(--ink) 5%,transparent)}.msb .navWrap{padding:15px 14px 11px}.msb .nav{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:3px;background:color-mix(in srgb,var(--ink) 3%,var(--paper));padding:4px;border:1px solid var(--line);border-radius:14px}
      .msb .nav button{justify-content:center;color:var(--muted);border-radius:10px;font-size:13px;font-weight:560;min-height:35px;padding:5px 4px;text-align:center;gap:6px;position:relative}
      .msb .nav button:hover{color:var(--ink);background:var(--hover)}.msb .nav button[aria-pressed=true]{background:var(--tint);color:var(--accent);font-weight:680;box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--accent) 17%,transparent)}.msb .nav button[aria-pressed=true] svg{color:var(--accent)}
      .msb .shell .headMain,.msb .shell .navWrap{position:relative;z-index:1}
      .msb .shell .brandLine h2{color:#f8fafc}.msb .shell .version{color:rgba(219,234,254,.78);border-color:rgba(191,219,254,.18);background:rgba(148,163,184,.12)}
      .msb .shell .context{color:rgba(203,213,225,.70)}.msb .shell .context button{color:rgba(219,234,254,.78);border-color:rgba(191,219,254,.15);background:rgba(148,163,184,.10)}.msb .shell .context button:hover{color:#fff;border-color:rgba(147,197,253,.32);background:rgba(96,165,250,.16)}
      .msb .shell .refreshBtn{color:#f1f5f9;background:rgba(255,255,255,.07);border-color:rgba(203,213,225,.22);box-shadow:inset 0 1px 0 rgba(255,255,255,.08)}.msb .shell .refreshBtn:hover:enabled{color:#fff;background:rgba(255,255,255,.13)}
      .msb .shell .nav{background:rgba(255,255,255,.045);border-color:rgba(191,219,254,.12)}.msb .shell .nav button{color:rgba(226,232,240,.68)}
      .msb .shell .nav button:hover{color:#fff;background:rgba(255,255,255,.07)}.msb .shell .nav button[aria-pressed=true]{background:rgba(125,168,255,.17);color:#dbeafe;box-shadow:inset 0 0 0 1px rgba(147,197,253,.22)}.msb .shell .nav button[aria-pressed=true] svg{color:#bfdbfe}
      .msb .btn,.msb .nav button,.msb .pick,.msb .modelToggle,.msb .flip,.msb .jump{transition:background-color .14s,border-color .14s,color .14s}
      .msb .announce{position:sticky;top:8px;z-index:5;display:flex;justify-content:center;height:0;pointer-events:none}.msb .notice{align-self:flex-start;display:flex;align-items:center;gap:6px;background:var(--ink);color:var(--paper);padding:7px 13px;border-radius:9px;font-size:13px;box-shadow:0 4px 14px color-mix(in srgb,var(--ink) 18%,transparent)}
      .msb .notice progress{width:44px;height:5px;accent-color:var(--paper)}.msb .alert{position:sticky;top:6px;z-index:4;margin-top:14px;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:11px 13px;color:var(--bad);background:color-mix(in srgb,var(--bad) 7%,var(--paper));border:1px solid color-mix(in srgb,var(--bad) 22%,var(--line));font-size:13px;border-radius:11px}
      .msb .alert span{flex:1 1 180px}.msb .alert .btn{color:var(--ink)}.msb .badge{display:inline-flex;color:var(--good);gap:4px;font-size:11.5px;font-weight:650;padding:2px 7px;border-radius:99px;background:color-mix(in srgb,var(--good) 10%,transparent);white-space:nowrap}
      .msb .pageHead{display:flex;align-items:flex-start;justify-content:space-between;gap:12px 18px;flex-wrap:wrap;margin-bottom:15px}.msb .pageIntro{flex:1 1 260px;min-width:0}.msb .pageHead h3{line-height:1.3}.msb .pageHead p{margin-top:5px;max-width:65ch}
      .msb .sectionHead{margin-bottom:11px}.msb .sectionHead h3{font-size:15.5px;font-weight:680;letter-spacing:-.015em}.msb .sectionHead p{margin-top:3px}
      .msb .panel{border:1px solid var(--line);border-radius:16px;min-width:0;background:var(--paper);overflow:hidden;box-shadow:var(--soft-shadow)}.msb .panel>*+*{border-top:1px solid color-mix(in srgb,var(--line) 82%,transparent)}
      .msb .jump{display:grid;grid-template-columns:32px minmax(0,1fr) auto 15px;gap:12px;width:100%;min-height:62px;padding:12px 17px;background:transparent;text-align:left;transition:background-color .14s}.msb .jump:hover{background:color-mix(in srgb,var(--accent) 4%,var(--paper))}
      .msb .jumpIcon{display:grid;place-items:center;width:33px;height:33px;border-radius:10px;color:var(--accent);background:var(--tint)}.msb .jumpCopy{display:grid;gap:1px;min-width:0}.msb .jumpCopy small{font-size:11.5px}.msb .jumpCopy strong{font-weight:620;font-size:14px;letter-spacing:-.012em}
      .msb .jumpValue{font-size:12.5px;color:var(--muted);text-align:right;max-width:240px;overflow-wrap:anywhere}.msb .jump>svg:last-child{color:var(--muted);transition:color .14s,transform .14s}.msb .jump:hover>svg:last-child{color:var(--accent);transform:translateX(2px)}.msb .jump .chev{color:var(--muted)}
      .msb .overviewHead{display:flex;align-items:center;gap:10px;margin-bottom:5px;padding:0 8px}.msb .overviewHead h3{flex:none;font-size:12.5px;font-weight:650;letter-spacing:.045em;color:var(--muted)}.msb .overviewHead::after{content:'';flex:1;height:1px;background:linear-gradient(90deg,var(--line),transparent);margin-left:2px}
      .msb .overviewList{display:grid;min-width:0}.msb .overviewList .jump{grid-template-columns:28px minmax(0,1fr) 15px;gap:12px;min-height:59px;padding:12px 8px;border-radius:0;background:transparent}.msb .overviewList .jump+.jump{border-top:1px solid color-mix(in srgb,var(--line) 78%,transparent)}
      .msb .overviewList .jumpIcon{width:28px;height:28px;border-radius:0;background:transparent}.msb .overviewList .jump:hover{background:color-mix(in srgb,var(--accent) 4%,transparent);border-radius:11px}.msb .overviewList .jump:hover+.jump{border-top-color:transparent}
      .msb .siteEntry{position:relative;isolation:isolate;overflow:hidden;display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:13px;min-height:80px;padding:15px 18px;border:1px solid color-mix(in srgb,var(--accent) 17%,var(--line));border-radius:18px;color:var(--ink);text-decoration:none;background:radial-gradient(92% 180% at 100% 0%,color-mix(in srgb,var(--accent) 12%,transparent),transparent 58%),linear-gradient(115deg,color-mix(in srgb,var(--accent) 5%,var(--paper)),color-mix(in srgb,#7c3aed 5%,var(--paper)));box-shadow:0 20px 38px -32px rgba(0,0,0,.4);transition:transform .18s,border-color .18s,box-shadow .18s}
      .msb .siteEntry::after{content:'';position:absolute;z-index:-1;right:-35px;top:-90px;width:230px;height:230px;border-radius:50%;background:radial-gradient(circle,color-mix(in srgb,#86efac 15%,transparent),transparent 67%);pointer-events:none}
      .msb .siteEntry:hover{text-decoration:none;border-color:color-mix(in srgb,var(--accent) 42%,var(--line));transform:translateY(-1px);box-shadow:0 25px 42px -30px rgba(0,0,0,.44)}
      .msb .siteEntryMark{display:grid;place-items:center;width:44px;height:44px}.msb .siteEntryMark .mark{filter:drop-shadow(0 6px 10px rgba(0,0,0,.16))}
      .msb .siteEntryCopy{display:grid;gap:1px;min-width:0}.msb .siteEntryCopy strong{font-size:16px;font-weight:710;letter-spacing:-.025em;line-height:1.45}.msb .siteEntryCopy small{font-size:11.5px;line-height:1.5}
      .msb .siteEntryGo{display:grid;place-items:center;width:38px;height:38px;border-radius:50%;color:var(--paper);background:var(--ink);transition:transform .18s,background-color .18s,color .18s}.msb .siteEntry:hover .siteEntryGo{background:var(--accent);color:var(--paper);transform:translate(1px,-1px)}
      .msb .hero{position:relative;z-index:1;min-height:152px;padding:1px 28px 24px;display:grid;align-content:center;color:#f8fafc;background:transparent}
      .msb .shell::before{content:'';position:absolute;inset:0;z-index:0;pointer-events:none;opacity:.42;background-image:radial-gradient(1.1px 1.1px at 19px 23px,rgba(255,255,255,.72) 99%,transparent),radial-gradient(1px 1px at 92px 66px,rgba(219,234,254,.7) 99%,transparent),radial-gradient(.8px .8px at 148px 34px,rgba(255,255,255,.6) 99%,transparent),radial-gradient(.8px .8px at 62px 124px,rgba(191,219,254,.55) 99%,transparent);background-size:196px 162px,224px 184px,264px 204px,304px 222px}
      .msb .heroCopy{position:relative;z-index:2;display:grid;gap:4px;max-width:72%}.msb .balanceLabel{font-size:12.5px;font-weight:550;letter-spacing:.025em;color:rgba(219,234,254,.68)}
      .msb .amount{font-size:38px;font-weight:730;letter-spacing:-.045em;line-height:1.24;color:#f8fafc;text-shadow:0 2px 18px rgba(0,0,0,.18)}
      .msb .heroFacts{display:flex;gap:5px 17px;flex-wrap:wrap;margin-top:3px}.msb .heroFact{display:inline-flex;align-items:baseline;gap:5px;font-size:12px;color:rgba(203,213,225,.68)}.msb .heroFact b{font-size:12px;font-weight:600;color:#f1f5f9}
      .msb .heroTime{color:rgba(203,213,225,.58);font-size:11.5px;margin-top:1px}.msb .watermark{position:absolute;z-index:1;right:26px;top:50%;transform:translateY(-50%) rotate(-7deg);opacity:.58;filter:saturate(1.07) drop-shadow(0 16px 28px rgba(3,10,22,.32));pointer-events:none}
      .msb .hero .btn{margin-top:9px;justify-self:start}.msb .hero .btn.solid{background:#f8fafc;color:#0b1220;border-color:#f8fafc;box-shadow:0 6px 20px rgba(0,0,0,.22)}.msb .hero .btn.solid:hover:enabled{background:#e9effa;color:#0b1220;opacity:1}
      .msb .heroEmpty{max-width:68%;gap:5px}.msb .heroEmpty h3{font-size:24px;color:#f8fafc}.msb .heroEmpty p{font-size:12.5px;color:rgba(219,234,254,.72)}.msb .hero p{color:rgba(219,234,254,.70)}
      .msb .empty{display:grid;justify-items:center;text-align:center;gap:9px;padding:32px 18px;border:1px dashed var(--edge);border-radius:16px;background:color-mix(in srgb,var(--paper) 76%,transparent)}.msb .emptyIcon{display:grid;place-items:center;width:42px;height:42px;border-radius:12px;background:var(--tint);color:var(--accent)}.msb .empty h4{font-size:15px}.msb .empty p{font-size:12.5px}
      .msb .entry,.msb .route{gap:12px;flex-wrap:wrap;padding:13px 16px;min-height:62px}.msb .entry.current{background:color-mix(in srgb,var(--accent) 4%,var(--paper))}
      .msb .radioMark{display:grid;place-items:center;flex:none;width:19px;height:19px;border-radius:50%;border:1.5px solid var(--edge);color:var(--paper);background:var(--paper)}.msb .radioMark.on{border-color:var(--accent);background:var(--accent)}
      .msb .entryCopy{flex:1;min-width:0;display:grid;gap:1px}.msb .entryCopy strong{font-size:14px;font-weight:600}.msb .entryCopy small{font-variant-numeric:tabular-nums;letter-spacing:.03em}
      .msb .entryActions{display:flex;align-items:center;gap:5px;flex-wrap:wrap;margin-left:auto}.msb .confirm{flex-basis:100%;padding:11px 0 1px;border-top:1px solid var(--line)}.msb .confirm p{color:var(--bad);flex:1 1 160px;font-size:12.5px}
      .msb .formPanel{display:grid;gap:14px;padding:19px;border:1px solid var(--line);border-radius:16px;background:linear-gradient(150deg,var(--paper),var(--wash));box-shadow:var(--soft-shadow)}.msb .formHead{display:flex;align-items:flex-start;justify-content:space-between;gap:8px 14px;flex-wrap:wrap}.msb .formHead h4{font-size:15px}.msb .fields{display:grid;grid-template-columns:minmax(0,1.65fr) minmax(0,1fr);gap:12px}
      .msb label.field{display:grid;align-content:start;gap:6px;min-width:0;font-size:12px;font-weight:600;color:var(--muted)}.msb label.field>span{font-weight:450;font-size:11px}
      .msb input:not([type=checkbox]),.msb .pick{background:var(--paper);width:100%;border:1px solid var(--edge);border-radius:10px;min-height:39px;font-size:13px;font-weight:400;line-height:1.4;padding:8px 11px;color:var(--ink)}
      .msb input::placeholder{color:var(--muted)}.msb input:hover,.msb .pick:hover{border-color:color-mix(in srgb,var(--accent) 35%,var(--edge))}.msb .pick{position:relative;display:flex;gap:6px;align-items:center;justify-content:space-between;min-width:0}.msb .pick>svg{color:var(--muted)}
      .msb .pick select{position:absolute;inset:0;opacity:0;width:100%;height:100%;cursor:pointer;appearance:auto}.msb .pick option{background:var(--paper);color:var(--ink)}.msb .pick .selection{min-width:0}
      .msb .formFoot{display:flex;justify-content:space-between;align-items:center;gap:10px 14px;flex-wrap:wrap}.msb .secureNote{display:flex;align-items:center;gap:5px;color:var(--muted);font-size:12px}.msb .secureNote svg{color:var(--good)}
      .msb .filterBar{display:grid;grid-template-columns:minmax(0,1fr) minmax(125px,24%) minmax(108px,20%);gap:8px;align-items:center}.msb .searchBox{position:relative;display:grid;min-width:0}.msb .searchBox>svg{position:absolute;left:11px;top:50%;transform:translateY(-50%);color:var(--muted);pointer-events:none}.msb .searchBox input{padding-left:33px}
      .msb .filterBar .pick{min-height:39px;font-size:13px}.msb .filterBar .selection{white-space:nowrap;text-overflow:ellipsis;overflow:hidden}.msb .modelMeta{margin:12px 1px 13px;gap:6px 12px;color:var(--muted);font-size:12px;min-height:27px}.msb .countText b{color:var(--ink);font-weight:650}
      .msb .metaButton{display:inline-flex;align-items:center;gap:4px;color:var(--muted);font-size:12px;min-height:26px;padding:2px 4px;border-radius:6px}.msb .metaButton:hover{color:var(--ink);background:var(--hover)}.msb .metaButton[aria-expanded=true]{color:var(--accent)}
      .msb .helpBox{margin-bottom:13px;padding:11px 13px;border:1px solid color-mix(in srgb,var(--accent) 13%,var(--line));border-radius:12px;background:color-mix(in srgb,var(--accent) 4%,var(--paper))}.msb .helpBox p{font-size:12px;line-height:1.65}
      .msb .catalog{border:1px solid var(--line);border-radius:16px;background:var(--paper);overflow:hidden;box-shadow:var(--soft-shadow)}.msb .family+.family{border-top:1px solid var(--line)}
      .msb .familyHead,.msb .modelRow{display:grid;grid-template-columns:minmax(0,1fr) 184px 44px;gap:12px;align-items:center;padding:9px 16px}.msb .familyHead{background:var(--wash);min-height:38px;color:var(--muted);font-size:11.5px}
      .msb .familyHead h4{font-size:12px;font-weight:650;display:flex;align-items:center;gap:6px}.msb .familyHead h4:before{content:'';width:5px;height:5px;border-radius:50%;background:var(--accent)}.msb .familyHead small{font-weight:450;font-size:11px}.msb .familyHead .colEnd{text-align:center}
      .msb .modelBlock+.modelBlock{border-top:1px solid color-mix(in srgb,var(--line) 75%,transparent)}.msb .modelRow{min-height:64px;padding-block:10px}.msb .modelBlock.open .modelRow{background:color-mix(in srgb,var(--accent) 3%,var(--paper))}.msb .modelBlock.inactive .modelID{color:var(--muted)}
      .msb .modelToggle{display:flex;align-items:center;gap:7px;min-width:0;padding:3px 2px;border-radius:7px;background:transparent;text-align:left}.msb .modelToggle>.chev{color:var(--muted);transition:transform .15s}.msb .modelToggle[aria-expanded=true]>.chev{transform:rotate(90deg);color:var(--accent)}.msb .modelCopy{display:grid;gap:2px;min-width:0}
      .msb .modelID{display:flex;align-items:baseline;flex-wrap:wrap;gap:1px 6px;font-size:13.5px;font-weight:600;line-height:1.45}.msb .mult{font-size:10.5px;font-weight:500;padding:0 4px;line-height:1.55;border-radius:5px;background:var(--wash);color:var(--muted)}
      .msb .modelCaps{display:block;font-size:11.5px;color:var(--muted);line-height:1.4}.msb .modelCaps .custom{color:var(--accent);font-weight:550}
      .msb .wire{width:100%;min-height:38px;padding:4px 8px 4px 10px;border:1px solid var(--line);border-radius:9px;background:var(--paper);gap:3px}.msb .wire:hover{border-color:var(--edge);background:var(--paper)}.msb .wire:hover svg{color:var(--ink)}
      .msb .wire .selection{display:grid;justify-items:start;gap:0;line-height:1.3}.msb .wireName{font-size:12px;font-weight:550;color:var(--ink)}.msb .wireMode{font-size:10px;color:var(--muted);font-weight:500}.msb .wireMode.fixed{color:var(--accent);font-weight:650}
      .msb .flip{display:grid;place-items:center;justify-self:center;width:40px;min-height:34px;border-radius:8px}.msb .flipTrack{width:32px;height:18px;border-radius:99px;background:color-mix(in srgb,var(--muted) 50%,var(--paper));display:flex;align-items:center;padding:3px}
      .msb .flipTrack:before{content:'';border-radius:50%;width:12px;height:12px;background:var(--paper);box-shadow:0 1px 2px color-mix(in srgb,var(--ink) 22%,transparent)}.msb .flip[aria-checked=true] .flipTrack{background:var(--accent);justify-content:flex-end}
      .msb .modelOptions{display:grid;gap:11px;padding:14px 16px 16px 36px;border-top:1px solid var(--line);background:var(--wash)}.msb .optionHead{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}.msb .optionHead h4{font-size:12.5px}.msb .chips{display:flex;align-items:center;gap:7px;flex-wrap:wrap}
      .msb .capToggle{display:inline-flex;align-items:center;gap:6px;min-height:30px;padding:4px 10px;border:1px solid var(--line);border-radius:99px;background:var(--paper);font-size:12px;font-weight:500;cursor:pointer}.msb .capToggle:has(input:checked){border-color:color-mix(in srgb,var(--accent) 40%,var(--line));background:var(--tint);font-weight:600}.msb input[type=checkbox]{margin:0;width:13px;height:13px;accent-color:var(--accent)}
      .msb .optionNote{font-size:11.5px;line-height:1.7;color:var(--muted);max-width:72ch}.msb .optionNote+.optionNote{margin-top:-4px}
      .msb .tune{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:12px 17px;align-items:end;padding-top:12px;border-top:1px solid var(--line)}.msb .tune .field{width:100%}.msb .tune .pick,.msb .tune input{min-height:37px}
      .msb .tune form{display:flex;align-items:end;gap:8px;min-width:0}.msb .tune form .field{flex:1;min-width:86px}.msb .tune form .btn{flex:none;min-height:37px;white-space:nowrap}.msb .tune input[type=number]{width:100%}
      .msb .mediaGrid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}.msb .mediaCard{display:flex;flex-direction:column;min-width:0;padding:19px;border:1px solid var(--line);border-radius:16px;background:var(--paper);box-shadow:var(--soft-shadow)}.msb .mediaCard.selected{border-color:color-mix(in srgb,var(--accent) 46%,var(--line));background:linear-gradient(155deg,var(--paper) 42%,var(--tint))}
      .msb .mediaGlyph{display:grid;place-items:center;width:38px;height:38px;border-radius:11px;color:var(--accent);background:var(--tint);margin-bottom:12px}.msb .mediaCard.selected .mediaGlyph{color:var(--paper);background:var(--accent)}.msb .mediaCard h4{font-size:15.5px;font-weight:680}.msb .mediaCard p{font-size:12.5px;margin-top:4px;min-height:39px}.msb .mediaSelect{margin-top:14px}
      .msb .disabledModels{display:grid;gap:4px;margin-top:10px}.msb .disabledModel{display:flex;align-items:center;justify-content:space-between;gap:8px;min-width:0}.msb .disabledModel small{overflow-wrap:anywhere}
      .msb .linkPanel{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:17px 19px;border:1px solid var(--line);border-radius:16px;background:var(--paper);box-shadow:var(--soft-shadow)}.msb .linkPanel .btn{flex:none}
      .msb .networkNote{display:flex;align-items:flex-start;gap:7px;padding:13px 3px 0;color:var(--muted)}.msb .networkNote svg{margin-top:2px}.msb .networkNote p{font-size:12px;line-height:1.65;max-width:78ch}
      .msb .routeResult{display:grid;justify-items:end;gap:0;min-width:76px;text-align:right;line-height:1.35}.msb .latencyValue{font-size:15px;font-weight:680;letter-spacing:-.01em;color:var(--ink)}.msb .latencyValue.good{color:var(--good)}.msb .latencyError{font-size:11.5px;font-weight:600;color:var(--bad)}.msb .latencyNone{font-size:11.5px;color:var(--muted)}.msb .testTime{font-size:10px;color:var(--muted);font-weight:400}
      .msb .routeCopy{display:grid;gap:2px;flex:1;min-width:0}.msb .routeName{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.msb .routeName strong{font-size:14.5px;font-weight:620}.msb .routeTag{font-size:10.5px;line-height:1.55;font-weight:550;color:var(--muted);padding:0 6px;border-radius:99px;border:1px solid var(--line);background:var(--wash)}.msb .routeActions{display:flex;align-items:center;justify-content:flex-end;gap:4px;flex-wrap:wrap}
      .msb .familyHead{display:flex;align-items:center;justify-content:space-between;min-height:38px;padding:9px 16px}
      .msb .modelItem{display:grid;grid-template-columns:minmax(0,1fr) auto 15px;gap:12px;align-items:center;width:100%;min-height:64px;padding:11px 15px;color:var(--ink);background:transparent;text-align:left}
      .msb .modelItem+.modelItem{border-top:1px solid color-mix(in srgb,var(--line) 75%,transparent)}.msb .modelItem:hover{background:color-mix(in srgb,var(--ink) 3%,var(--paper))}.msb .modelItem:hover .modelChevron{color:var(--accent)}.msb .modelItem:focus-visible{outline-offset:-2px}.msb .modelItem.off .modelID{color:var(--muted)}
      .msb .modelItemMeta{display:grid;justify-items:end;gap:2px;min-width:max-content;max-width:300px;text-align:right}.msb .protocolSummary{display:flex;align-items:center;justify-content:flex-end;gap:5px;flex-wrap:wrap;font-size:11.5px;line-height:1.4;color:var(--muted)}
      .msb .protocolMode{font-size:10px;line-height:1.55;font-weight:550;color:var(--muted);padding:0 5px;border:1px solid var(--line);border-radius:99px;background:var(--paper)}.msb .protocolMode.fixed{color:var(--accent);border-color:color-mix(in srgb,var(--accent) 34%,var(--line));background:var(--tint)}
      .msb .modelState{display:inline-flex;align-items:center;gap:5px;font-size:11px;line-height:1.4;font-weight:550;color:var(--good)}.msb .modelState.off{color:var(--muted)}.msb .stateDot{width:5px;height:5px;border-radius:50%;background:currentColor}.msb .modelChevron{color:var(--muted)}
      .msb .modelDetail{display:grid;gap:14px}.msb .detailNav{display:flex;align-items:center;justify-content:space-between;gap:8px 12px;flex-wrap:wrap}
      .msb .backButton{display:inline-flex;align-items:center;gap:5px;min-height:32px;padding:4px 8px 4px 6px;border-radius:7px;font-size:12.5px;font-weight:600;color:var(--muted);background:transparent}.msb .backButton:hover{color:var(--ink);background:var(--hover)}.msb .detailCrumb{font-size:11.5px;color:var(--muted);padding-right:3px}
      .msb .detailHero{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;padding:22px 23px;border:1px solid color-mix(in srgb,var(--accent) 23%,var(--line));border-radius:18px;background:radial-gradient(80% 160% at 95% 0%,color-mix(in srgb,var(--accent) 8%,transparent),transparent 58%),linear-gradient(135deg,var(--paper) 35%,var(--tint));box-shadow:var(--soft-shadow)}
      .msb .detailIdentity{display:grid;gap:3px;min-width:0;flex:1 1 240px}.msb .detailFamily{font-size:12px;color:var(--accent);font-weight:600}.msb .detailTitle{display:flex;align-items:baseline;flex-wrap:wrap;gap:5px 9px}.msb .detailTitle h3{font-size:24px;letter-spacing:-.03em;line-height:1.3;font-weight:690;overflow-wrap:anywhere}.msb .detailMult{font-size:12px;line-height:1.65;padding:0 7px;border-radius:6px;background:color-mix(in srgb,var(--paper) 72%,transparent);border:1px solid var(--line)}
      .msb .detailEnable{display:flex;align-items:center;gap:11px;flex:none}.msb .detailEnableCopy{text-align:right;max-width:230px}.msb .detailEnableCopy strong{font-size:13px}.msb .detailFlip{justify-self:auto}
      .msb .detailPanel{display:grid;border:1px solid var(--line);border-radius:16px;background:var(--paper);overflow:hidden;box-shadow:var(--soft-shadow)}.msb .detailSection{padding:20px 22px;display:grid;gap:13px;min-width:0}.msb .detailSection+.detailSection{border-top:1px solid color-mix(in srgb,var(--line) 82%,transparent)}
      .msb .detailSectionHead{display:grid;gap:3px;max-width:72ch}.msb .detailSectionHead h4{font-size:14px;font-weight:650}.msb .detailSectionHead p{font-size:12px;line-height:1.65;color:var(--muted)}
      .msb .detailControl{display:grid;gap:8px;justify-items:start;min-width:0;width:100%}.msb .detailPick{width:min(100%,360px);min-height:42px;padding:8px 11px 8px 12px;font-size:13.5px}.msb .detailControl>small{font-size:11.5px}
      .msb .capFixed{cursor:default;background:var(--tint);border-color:color-mix(in srgb,var(--accent) 35%,var(--line));font-weight:600}.msb .detailTune{padding-top:0;border-top:0}.msb .detailSection .optionNote{font-size:11.5px;line-height:1.65}
      .msb .modelDefaults{display:flex;align-items:flex-start;flex-wrap:wrap;gap:11px 24px}.msb .defaultMetric{display:grid;gap:1px;min-width:120px}.msb .defaultMetric small{font-size:11.5px}.msb .defaultMetric strong{font-size:17px;line-height:1.4;font-weight:660;letter-spacing:-.015em;font-variant-numeric:tabular-nums}
      .msb .limitForm{display:grid;gap:12px}.msb .limitFields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px 16px}.msb .limitInput{display:flex;align-items:center;gap:6px;min-width:0}.msb .limitInput input{min-width:0;font-variant-numeric:tabular-nums}.msb .limitTag{font-size:10.5px;line-height:1.6;font-weight:600;color:var(--accent);white-space:nowrap;padding:0 6px;border:1px solid color-mix(in srgb,var(--accent) 25%,var(--line));border-radius:99px;background:var(--tint)}.msb .limitActions{display:flex;align-items:center;justify-content:flex-end;gap:8px;flex-wrap:wrap;min-height:32px}
      .msb .vendorLogo{display:grid;place-items:center;flex:none;width:18px;height:18px;color:var(--ink);line-height:1;overflow:hidden}.msb .vendorLogo svg{display:block;width:18px;height:18px}.msb .vendorLogo.vendorOther{color:var(--muted)}
      .msb .modelBrowser{display:grid;grid-template-columns:156px minmax(0,1fr);height:clamp(240px,calc(100dvh - 360px),580px);min-height:0;border:1px solid var(--line);border-radius:16px;background:var(--paper);overflow:hidden;box-shadow:var(--soft-shadow)}
      .msb .vendorRail{display:flex;flex-direction:column;gap:2px;min-width:0;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:9px 8px;background:color-mix(in srgb,var(--accent) 3.5%,var(--paper));border-right:1px solid var(--line);scrollbar-width:thin}
      .msb .vendorBtn{display:grid;grid-template-columns:18px minmax(0,1fr) auto;gap:7px;align-items:center;min-height:38px;padding:6px 8px;width:100%;border-radius:10px;color:var(--ink);background:transparent;text-align:left;flex:none}
      .msb .vendorBtn:hover{background:var(--hover)}.msb .vendorBtn[aria-pressed=true]{background:var(--tint);color:var(--accent);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--accent) 14%,transparent)}
      .msb .vendorBtn .vendorName{font-size:12.5px;font-weight:550;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}.msb .vendorBtn[aria-pressed=true] .vendorName{font-weight:650}
      .msb .vendorCounts{font-size:11px;color:var(--muted);font-variant-numeric:tabular-nums;white-space:nowrap;justify-self:end}.msb .vendorCounts b{color:var(--accent);font-weight:650}.msb .vendorBtn[aria-pressed=true] .vendorCounts{color:color-mix(in srgb,var(--accent) 70%,var(--muted))}
      .msb .vendorRule{display:block;height:1px;background:var(--line);margin:5px 7px;flex:none}
      .msb .modelPane{display:grid;grid-template-rows:auto auto minmax(0,1fr);min-width:0;min-height:0;background:var(--paper)}
      .msb .modelPaneHead{display:flex;align-items:center;justify-content:space-between;gap:8px 12px;flex-wrap:wrap;padding:13px 16px 10px}.msb .modelPaneTitle{display:flex;align-items:center;gap:7px;min-width:0}
      .msb .modelPaneTitle h4{font-size:15px;font-weight:670;letter-spacing:-.015em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.msb .paneCount{font-size:11.5px;color:var(--muted);font-variant-numeric:tabular-nums;white-space:nowrap}
      .msb .paneActions{display:flex;align-items:center;gap:5px;margin-left:auto}.msb .paneAction{color:var(--accent);min-height:30px;padding:3px 6px;font-size:12px;font-weight:600;border-radius:6px}.msb .paneAction:hover:enabled{background:var(--tint);color:var(--accent)}
      .msb .paneHelp{color:var(--muted);padding:3px;min-height:26px;width:26px;min-width:26px;display:inline-grid;place-items:center;border-radius:6px}.msb .paneHelp:hover{background:var(--hover);color:var(--ink)}
      .msb .modelSearchRow{display:flex;align-items:center;gap:6px;padding:0 14px 11px}.msb .modelSearchRow .searchBox{flex:1;min-width:0}.msb .modelSearchRow .searchBox input{min-height:35px;font-size:12.5px;background:var(--wash);border-color:transparent}.msb .modelSearchRow .searchBox:hover input,.msb .modelSearchRow .searchBox:focus-within input{border-color:var(--edge);background:var(--paper)}
      .msb .matchCount{font-size:11px;color:var(--muted);white-space:nowrap}
      .msb .modelRows{display:grid;align-content:start;min-height:0;overflow-y:auto;overscroll-behavior:contain;border-top:1px solid var(--line);scrollbar-width:thin}
      .msb .modelPick{display:grid;grid-template-columns:minmax(0,1fr) 32px;gap:7px;align-items:center;min-height:60px;padding:8px 13px 8px 14px;transition:background-color .14s}.msb .modelPick+.modelPick{border-top:1px solid color-mix(in srgb,var(--line) 72%,transparent)}.msb .modelPick:hover{background:color-mix(in srgb,var(--accent) 4%,var(--paper))}
      .msb .modelOpen{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:10px;align-items:center;min-width:0;width:100%;min-height:42px;padding:2px;border-radius:8px;background:transparent;text-align:left}.msb .modelOpenCopy{display:grid;gap:1px;min-width:0}
      .msb .modelOpen strong{font-size:13.5px;font-weight:620;line-height:1.45;color:var(--ink);overflow-wrap:anywhere}.msb .modelEndpoint{font-size:11px;line-height:1.45;color:var(--muted)}
      .msb .modelPick.off .modelOpen strong{color:var(--muted);font-weight:500}.msb .modelPick.off .modelOpen .vendorLogo{opacity:.62;filter:saturate(.55)}
      .msb .modelDetailsArrow{color:var(--muted);opacity:0;transition:opacity .14s,transform .14s}.msb .modelPick:hover .modelDetailsArrow,.msb .modelOpen:focus-visible .modelDetailsArrow{opacity:1;color:var(--accent);transform:translateX(1px)}
      .msb .modelCheck{display:grid;place-items:center;justify-self:end;width:32px;height:32px;border-radius:9px;cursor:pointer}.msb .modelCheck:hover{background:var(--tint)}.msb .modelCheck input{width:18px;height:18px;margin:0;accent-color:var(--accent);cursor:pointer}
      .msb .modelRows .empty{margin:16px;min-height:220px;align-content:center}.msb .modelRows .emptyIcon{width:38px;height:38px}.msb .modelPane .helpBox{margin:0 14px 10px}
      .msb .detailFamily{display:flex;align-items:center;gap:5px}.msb .detailFamily .vendorLogo{width:15px;height:15px}.msb .detailFamily .vendorLogo svg{width:15px;height:15px}
      @container msb (max-width:540px){.msb .familyHead,.msb .modelRow{grid-template-columns:minmax(0,1fr) 166px 40px;gap:9px;padding-inline:12px}.msb .modelOptions{padding-left:26px}.msb .headMain{padding-inline:17px}.msb .hero{padding-inline:20px}.msb .fields{grid-template-columns:minmax(0,1.45fr) minmax(0,1fr)}}
      @container msb (max-width:460px){.msb .filterBar{grid-template-columns:repeat(2,minmax(0,1fr))}.msb .searchBox{grid-column:1/-1}.msb .familyHead{display:none}.msb .modelRow{grid-template-columns:minmax(0,1fr) 40px;gap:3px 8px;padding:11px 12px}.msb .modelToggle{grid-column:1;grid-row:1}.msb .flip{grid-column:2;grid-row:1}.msb .wire{grid-column:1/-1;grid-row:2;margin-left:23px;width:calc(100% - 23px);min-height:33px;background:var(--wash)}.msb .wire .selection{display:flex;align-items:baseline;gap:6px;flex-wrap:wrap}.msb .modelOptions{padding:13px 12px 15px 24px}.msb .tune{grid-template-columns:minmax(0,1fr)}
        .msb .capToggle{min-height:34px;padding:5px 10px}.msb .jump{grid-template-columns:29px minmax(0,1fr) auto 13px;gap:9px;padding:11px 12px;min-height:56px}.msb .jumpIcon{width:29px;height:29px}.msb .jumpValue{max-width:135px;font-size:11.5px}.msb .hero{padding:1px 18px 20px;min-height:142px}.msb .heroCopy{max-width:82%}.msb .watermark{right:11px;opacity:.29}.msb .amount{font-size:31px}.msb .siteEntry{gap:11px;padding:14px 15px;min-height:74px}.msb .siteEntryCopy strong{font-size:15px}.msb .siteEntryGo{width:34px;height:34px}
        .msb .mediaGrid{grid-template-columns:minmax(0,1fr)}.msb .mediaCard p{min-height:0}.msb .mediaGlyph{margin-bottom:9px}.msb .entry,.msb .route{padding:12px;gap:9px}.msb .route{display:grid;grid-template-columns:19px minmax(0,1fr) auto;row-gap:5px;column-gap:9px}.msb .route>.radioMark{grid-column:1;grid-row:1}.msb .routeCopy{grid-column:2;grid-row:1}.msb .routeActions{grid-column:3;grid-row:1/3;max-width:132px}.msb .routeResult{grid-column:2;grid-row:2;display:flex;align-items:baseline;justify-content:flex-start;gap:5px;text-align:left;min-width:0}.msb .routeName{gap:5px}.msb .testTime{font-size:10px}.msb .pageHead{gap:10px}.msb .headMain{gap:8px;padding:15px 14px 0}.msb .brand{gap:9px}.msb .brandLine h2{font-size:19px}.msb .brand .mark{width:37px;height:37px}.msb .navWrap{padding:13px 9px 9px}.msb .nav button{font-size:12px;gap:4px}.msb .nav button svg{width:14px;height:14px}.msb .refreshBtn{padding-inline:9px}}
      @container msb (max-width:365px){.msb .refreshBtn .caption{display:none}.msb .refreshBtn{padding:7px}.msb .nav button svg{display:none}.msb .nav button{font-size:12px}.msb .brandLine h2{font-size:18px}.msb .fields{grid-template-columns:minmax(0,1fr)}.msb .heroCopy{max-width:100%}.msb .watermark{display:none}.msb .jumpValue{display:none}.msb .jump{grid-template-columns:29px minmax(0,1fr) 13px}.msb .jump .chev{grid-column:3}.msb .context button{max-width:170px}}
      @container msb (max-width:540px){.msb .detailHero{padding:18px}.msb .detailSection{padding:17px 16px}}
      @container msb (max-width:460px){.msb .familyHead{display:flex;padding:9px 12px}.msb .modelItem{grid-template-columns:minmax(0,1fr) 15px;gap:5px 9px;padding:12px}.msb .modelItemMeta{grid-column:1;grid-row:2;display:flex;align-items:center;justify-content:flex-start;flex-wrap:wrap;gap:4px 9px;text-align:left;max-width:none;min-width:0}.msb .protocolSummary{justify-content:flex-start}.msb .modelItem>.modelChevron{grid-column:2;grid-row:1/3}.msb .detailHero{padding:18px 16px;gap:14px}.msb .detailTitle h3{font-size:22px}.msb .detailEnableCopy .sub{display:none}.msb .detailEnableCopy{max-width:90px}.msb .detailSection{padding:17px 15px}.msb .detailTune{grid-template-columns:minmax(0,1fr)}}
      @container msb (max-width:460px){.msb .limitFields{grid-template-columns:minmax(0,1fr)}.msb .limitActions{justify-content:flex-start}}
      @container msb (max-width:540px){
        .msb .modelBrowser{grid-template-columns:minmax(0,1fr);height:clamp(220px,calc(100dvh - 360px),560px)}
        .msb .vendorRail{flex-direction:row;align-items:center;border-right:0;border-bottom:1px solid var(--line);padding:7px 8px;overflow-x:auto;overflow-y:hidden;gap:2px;scrollbar-width:none}.msb .vendorRail::-webkit-scrollbar{display:none}
        .msb .vendorRule{display:none}.msb .vendorBtn{grid-template-columns:16px auto auto;width:auto;flex:0 0 auto;padding:6px 9px;min-height:34px;border:1px solid transparent;white-space:nowrap}.msb .vendorBtn[aria-pressed=true]{border-color:color-mix(in srgb,var(--accent) 25%,var(--line))}
        .msb .vendorBtn .vendorName{overflow:visible}.msb .vendorLogo{width:16px;height:16px}.msb .vendorLogo svg{width:16px;height:16px}
        .msb .modelPaneHead{padding:12px 12px 8px}.msb .modelSearchRow{padding:0 11px 10px}.msb .modelRows .empty{margin:12px}.msb .modelPick{padding:8px 10px}
      }
      @media(pointer:coarse){.msb :is(.nav button,.btn,.flip,.pick,.external,.textLink,.capToggle,input:not([type=checkbox]),.metaButton,.modelItem,.backButton){min-height:44px}}
      @media(hover:none){.msb .modelDetailsArrow{opacity:.55}}
      @media(prefers-reduced-motion:reduce){.msb *{transition:none!important}}
      @media(forced-colors:active){.msb .flipTrack{border:1px solid ButtonText}.msb .flipTrack:before{background:ButtonText}.msb .nav button[aria-pressed=true]{outline:1px solid Highlight}.msb .pick{border:1px solid ButtonText}.msb .radioMark.on{background:Highlight}}
    `

    const div = (className, ...children) => h('div', { className }, ...children)
    const span = (className, ...children) => h('span', { className }, ...children)
    const button = (label, onClick, variant = 'outline', glyph, extra) => h('button', { type: 'button', className: `btn ${variant}`, onClick, ...extra }, glyph && icon(glyph), label)
    const link = (url, label) => h('a', { className: 'external', href: 'https://mossbridge.top' + url, target: '_blank', rel: 'noopener noreferrer' }, label, icon('out', 12))
    const muted = text => h('small', null, text)
    const field = (label, input) => h('label', { className: 'field' }, label, input)
    const badge = label => span('badge', icon('check', 13), label)
    const pageHead = (title, hint, action) => div('pageHead', div('pageIntro', h('h3', null, title), hint && h('p', null, hint)), action)
    const emptyBox = (glyph, title, hint, action) => div('empty', span('emptyIcon', icon(glyph, 21)), h('h4', null, title), hint && h('p', null, hint), action)
    const probeMessage = (result, t) => {
      if (!result) return null
      if (result.ok) return `${result.ms} ms`
      if (result.reason === 'http' && result.status) return `HTTP ${result.status}`
      return t(result.reason === 'timeout' ? 'timeout' : result.reason === 'network' ? 'unreachable' : result.reason === 'http' ? 'badStatus' : 'badResponse')
    }
    function select(label, value, options, onChange, variant = '', display) {
      const selected = options.find(([id]) => id === value)?.[1]
      return span(`pick ${variant}`, h('span', { className: 'selection', 'aria-hidden': true }, display ?? selected), icon('down', 14),
        h('select', { 'aria-label': label, title: selected, value, onChange: e => onChange(e.target.value) },
          ...options.map(([id, name]) => h('option', { key: id, value: id }, name))))
    }
    function QuotaBanner({ state, active, navigate, t }) {
      const { accounts, quota, fetchedAt } = state
      const amount = n => n == null ? '—' : quota.unit ? `$${(n / quota.unit).toLocaleString(undefined, { maximumFractionDigits: 5 })}` : `${n.toLocaleString()} ${t('units')}`
      const hasKeys = accounts.length > 0
      return active ? div('section hero quotaBand', h(Mark, { size: 154, className: 'watermark' }), div('heroCopy',
        span('balanceLabel', t('available')), h('strong', { className: 'amount' }, !quota ? t('quotaUnknown') : quota.unlimited ? t('unlimited') : amount(quota.available)),
        quota ? div('heroFacts',
          quota.used != null && span('heroFact', h('small', null, t('used')), h('b', null, amount(quota.used))),
          !!quota.expires && span('heroFact', h('small', null, t('expires')), h('b', null, new Date(quota.expires).toLocaleDateString()))) : !state.error && h('p', null, t('noQuota')),
        fetchedAt && span('heroTime', `${t('updated')} · ${new Date(fetchedAt).toLocaleString()}`))) :
        div('section hero quotaBand', h(Mark, { size: 154, className: 'watermark' }), div('heroCopy heroEmpty',
          h('h3', null, t(hasKeys ? 'choose' : 'start')), h('p', null, t(hasKeys ? 'chooseHelp' : 'welcome')),
          button(t(hasKeys ? 'keys' : 'addKey'), () => navigate('keys'), 'solid', hasKeys ? 'keys' : 'plus')))
    }
    function Header({ state, active, tab, navigate, refresh, busy, t }) {
      const domain = state?.origin.slice(8)
      return h('header', { className: 'shell' },
        div('ribbon'),
        div('headMain',
          div('brand', h(Mark, { size: 42 }),
            div('brandCopy', div('brandLine', h('h2', null, 'MOSSBRIDGE'), span('version', null, '0.0.1')),
              state && div('context',
                h('button', { type: 'button', title: `${t('current')}: ${domain}`, onClick: () => navigate('network') }, span('clip', domain)),
                span('sep'),
                h('button', { type: 'button', title: t('keys'), onClick: () => navigate('keys') }, icon('keys', 12),
                  span('clip', active ? active.label : t('noKey')), span('mask', active?.mask))))),
          active && button(span('caption', t('refresh')), refresh, 'outline refreshBtn', 'refresh', { disabled: busy, title: t('refreshAll'), 'aria-label': t('refreshAll') })),
        div('navWrap', h('nav', { className: 'nav', 'aria-label': 'MOSSBRIDGE' }, ...tabs.map(id => h('button', {
          key: id, type: 'button', 'aria-pressed': tab === id, onClick: () => navigate(id),
        }, icon(id), t(id))))),
        tab === 'account' && state && h(QuotaBanner, { state, active, navigate, t }))
    }

    function Overview({ t, state, active, navigate, chat }) {
      const { latency, origin } = state
      const jump = (id, label, value) => h('button', { type: 'button', className: 'jump', onClick: () => navigate(id) },
        span('jumpIcon', icon(id, 16)), span('jumpCopy', muted(label), h('strong', null, value)), icon('right', 15))
      const generated = ['image', 'video'].filter(kind => state.models.some(m => m.kind === kind && m.id === state[kind + 'Model'] && m.enabled))
      const probe = state.probes?.[origin]
      const networkValue = `${origin.slice(8)}${probe ? ` · ${probeMessage(probe, t)}` : latency == null ? '' : ` · ${latency} ms`}`
      return div('stack',
        div('', div('overviewHead', h('h3', null, t('connection'))), div('overviewList',
          h('button', { type: 'button', className: 'jump', onClick: () => navigate('keys') },
            span('jumpIcon', icon('keys', 16)), span('jumpCopy', muted(t('currentKey')), h('strong', null, active ? `${active.label}  ${active.mask}` : t('noKey'))), icon('right', 15)),
          active && h('button', { type: 'button', className: 'jump', onClick: () => navigate('models') },
            span('jumpIcon', icon('models', 16)), span('jumpCopy', muted(t('count')), h('strong', null, `${t('enabled')} ${chat.filter(m => m.enabled).length} / ${chat.length}`)), icon('right', 15)),
          active && h('button', { type: 'button', className: 'jump', onClick: () => navigate('media') },
            span('jumpIcon', icon('media', 16)), span('jumpCopy', muted(t('mediaTitle')), h('strong', null, generated.length ? generated.map(t).join(' / ') : t('off'))), icon('right', 15)),
          h('button', { type: 'button', className: 'jump', onClick: () => navigate('network') },
            span('jumpIcon', icon('network', 16)), span('jumpCopy', muted(t('current')), h('strong', null, networkValue)), icon('right', 15)))),
        h('a', { className: 'siteEntry', href: 'https://mossbridge.top/', target: '_blank', rel: 'noopener noreferrer' },
          span('siteEntryMark', h(Mark, { size: 36 })),
          span('siteEntryCopy', h('strong', null, `MOSSBRIDGE ${t('site')}`), muted(t('siteHint'))),
          span('siteEntryGo', icon('out', 16))))
    }
    function heading(title, hint) {
      return div('sectionHead', h('h3', null, title), hint && h('p', null, hint))
    }

    function Keys({ state, t, change }) {
      const [removing, confirm] = useState('')
      const [adding, showForm] = useState(!state.accounts.length)
      const form = adding || !state.accounts.length
      async function submit(event) {
        event.preventDefault()
        const currentForm = event.currentTarget
        const { secret, note } = currentForm.elements
        if (await change({ action: 'add', label: note.value, key: secret.value })) { secret.value = ''; note.value = '' }
      }
      const rows = state.accounts.map(a => {
        const current = a.id === state.active
        const confirmed = removing === a.id
        return h('div', { key: a.id, className: `entry${current ? ' current' : ''}` },
          span(`radioMark${current ? ' on' : ''}`, current && icon('check', 12)),
          div('entryCopy', h('strong', null, a.label), muted(a.mask)),
          div('entryActions',
            current ? badge(t('active')) : button(t('use'), async () => { if (await change({ action: 'switch', id: a.id })) confirm('') }, 'outline small', null, { 'aria-label': `${t('use')} ${a.label}` }),
            button(null, () => confirm(confirmed ? '' : a.id), 'text icon', 'trash', { 'aria-label': `${t('remove')} ${a.label}`, title: t('remove'), 'aria-expanded': confirmed })),
          confirmed && div('pair confirm', h('p', null, t('removeHelp'), current && ` ${t('removeActive')}`),
            div('tools', button(t('cancel'), () => confirm(''), 'text small'), button(t('confirm'), async () => {
              if (await change({ action: 'remove', id: a.id })) confirm('')
            }, 'dangerText small'))))
      })
      const addForm = form && h('form', { className: 'formPanel', autoComplete: 'off', onSubmit: submit },
        div('formHead', div('tight', h('h4', null, t('addKey')), muted(t('keyHelp'))), link('/keys', t('register'))),
        div('fields',
          field('API Key', h('input', { name: 'secret', type: 'password', autoComplete: 'new-password', placeholder: 'sk-…', required: true, minLength: 8, maxLength: 4096 })),
          field(t('label'), h('input', { name: 'note', placeholder: t('optional'), maxLength: 40 }))),
        div('formFoot',
          div('secureNote', icon('shield', 15), state.origin.slice(8)),
          div('tools',
            !!state.accounts.length && button(t('cancel'), () => showForm(false), 'text'),
            h('button', { type: 'submit', className: 'btn solid' }, t('add')))))
      return div('stack', div('',
        pageHead(t('keysTitle'), t('keysHelp'), !!state.accounts.length && !form && button(t('addKey'), () => { showForm(true); confirm('') }, 'solid', 'plus')),
        !!state.accounts.length && div('panel', ...rows)),
        addForm)
    }

    function ModelDetail({ m, t, change, onBack }) {
      const patch = value => change({ action: 'model', id: m.id, patch: value })
      // Only separate an explicit trailing multiplier for display. Send the original ID.
      const parts = /^(.+?)\s*\((\d+(?:\.\d+)?)x\)$/i.exec(m.id)
      const automatic = m.protocol === 'auto'
      const missing = ['image', 'audio', 'video'].filter(x => !m.allowed.includes(x))
      const effortLabel = value => value === 'none' || value === 'off' ? t('off') : value
      function updateInput(type, checked) {
        const inputs = checked ? [...m.inputs, type] : m.inputs.filter(x => x !== type)
        patch({ forProtocol: m.resolved, inputs })
      }
      const limitField = (label, name, current, fallback, min, custom) => h('label', { className: 'field' }, label,
        h('div', { className: 'limitInput' }, h('input', { name, type: 'number', inputMode: 'numeric', min, max: 100000000, step: 1,
          defaultValue: current, placeholder: String(fallback) }), custom && span('limitTag', null, t('custom'))),
        muted(`${t('default')} · ${fallback.toLocaleString()}`))
      const saveLimits = async event => {
        event.preventDefault()
        const form = event.currentTarget
        const read = name => {
          const raw = String(form.elements[name].value).trim()
          return raw === '' ? null : Number(raw)
        }
        await patch({ contextWindow: read('contextWindow'), maxOutputTokens: read('maxOutputTokens') })
      }
      return h('div', { className: 'modelDetail' },
        div('detailNav',
          h('button', { type: 'button', className: 'backButton', onClick: onBack, autoFocus: true }, icon('back', 15), t('backModels')),
          span('detailCrumb', `${t('models')} / ${vendorLabel(m.family, t)}`)),
        div('detailHero',
          div('detailIdentity',
            span('detailFamily', h(VendorMark, { family: m.family }), vendorLabel(m.family, t)),
            div('detailTitle', h('h3', null, parts ? parts[1] : m.id), parts && span('mult detailMult', null, `${parts[2]}×`)),
            parts && muted(m.id)),
          div('detailEnable',
            div('tight detailEnableCopy', h('strong', null, t(m.enabled ? 'enabled' : 'disabled')), muted(t(m.enabled ? 'modelOn' : 'modelOff'))),
            h('button', { type: 'button', role: 'switch', className: 'flip detailFlip', 'aria-checked': m.enabled,
              'aria-label': `${t('enable')} ${m.id}`, title: t(m.enabled ? 'enabled' : 'disabled'),
              onClick: () => patch({ enabled: !m.enabled }) }, span('flipTrack')))),
        div('detailPanel',
          h('section', { className: 'detailSection' },
            div('detailSectionHead', h('h4', null, t('protocol')), h('p', null, t('protocolHelp'))),
            div('detailControl',
              select(`${m.id} ${t('protocol')}`, m.protocol, [['auto', `${t('auto')} · ${wires[m.automatic]}`], ...Object.entries(wires)],
                protocol => patch({ protocol }), 'detailPick'),
              muted(`${t('resolvedAs')} · ${wires[m.resolved]}${automatic ? ` · ${t('auto')}` : ` · ${t('manual')}`}`))),
          h('section', { className: 'detailSection' },
            div('detailSectionHead', h('h4', null, t('input')), h('p', null, t('consent'))),
            div('chips',
              span('capToggle capFixed', null, icon('check', 12), t('text')),
              m.allowed.includes('image') && span('capToggle capFixed', null, icon('check', 12), t('image')),
              ...m.allowed.filter(type => type !== 'image').map(type => h('label', { key: type, className: 'capToggle' },
                h('input', { type: 'checkbox', checked: m.inputs.includes(type), onChange: e => updateInput(type, e.target.checked) }), t(type))),
              m.custom && button(t('reset'), () => patch({ inputs: null, forProtocol: m.resolved }), 'text small')),
            !!missing.length && h('p', { className: 'optionNote' }, t('unsupported') + missing.map(t).join(' / '))),
          h('section', { className: 'detailSection' },
            div('detailSectionHead', h('h4', null, t('advancedTitle')), h('p', null, t('officialDefaults'))),
            h('form', { className: 'limitForm', key: `${m.id}:${m.context}:${m.maxTokens}`, onSubmit: saveLimits },
              div('limitFields',
                limitField(t('context'), 'contextWindow', m.context, m.defaultContext, 1024, m.contextCustom),
                limitField(t('maxOutput'), 'maxOutputTokens', m.maxTokens, m.defaultMaxTokens, 1, m.maxTokensCustom)),
              div('limitActions',
                (m.contextCustom || m.maxTokensCustom) && button(t('resetLimits'), () => patch({ contextWindow: null, maxOutputTokens: null }), 'text small'),
                h('button', { type: 'submit', className: 'btn solid small' }, t('save')))),
            !!m.efforts.length && field(t('effort'), select(t('effort'), m.effort,
              [['', t('default')], ...m.efforts.map(x => [x, effortLabel(x)])], effort => patch({ effort }))),
            !!m.efforts.length && muted(t('autoSave')))))
    }

    function ModelItem({ m, t, change, onOpen, autoFocus }) {
      return h('div', { className: `modelPick${m.enabled ? '' : ' off'}` },
        h('button', { type: 'button', className: 'modelOpen', onClick: () => onOpen(m.id), autoFocus,
          title: `${t('details')}: ${m.id}`, 'aria-label': `${t('details')}: ${m.id}` },
          h(VendorMark, { family: m.family }),
          span('modelOpenCopy', h('strong', null, m.id), span('modelEndpoint', wireEndpoints[m.resolved] ?? wires[m.resolved])),
          icon('right', 14, 'modelDetailsArrow')),
        h('label', { className: 'modelCheck', title: t(m.enabled ? 'enabled' : 'disabled') },
          h('input', { type: 'checkbox', checked: m.enabled, 'aria-label': `${t('enable')} ${m.id}`,
            onChange: e => change({ action: 'model', id: m.id, patch: { enabled: e.target.checked } }) })))
    }

    function Models({ chat, t, change, filters, setFilters }) {
      const [help, showHelp] = useState(false)
      const [selectedModel, setSelectedModel] = useState('')
      const [returnId, setReturnId] = useState('')
      const rowsRef = useRef(null)
      const selected = selectedModel ? chat.find(m => m.id === selectedModel) : null
      useEffect(() => { if (selectedModel && !selected) setSelectedModel('') }, [chat, selectedModel, selected])
      useEffect(() => { if (rowsRef.current) rowsRef.current.scrollTop = 0 }, [filters.family, filters.status, filters.query])
      if (!chat.length) return emptyBox('models', t('noChat'))
      if (selected) return h(ModelDetail, { m: selected, t, change, onBack: () => setSelectedModel('') })
      const { query = '', family = '', status = '' } = filters
      const term = query.trim().toLowerCase()
      const vendors = [], byVendor = new Map()
      let totalEnabled = 0
      for (const m of chat) {
        let vendor = byVendor.get(m.family)
        if (!vendor) { vendor = { name: m.family, label: vendorLabel(m.family, t), rows: [], enabled: 0, total: 0 }; byVendor.set(m.family, vendor); vendors.push(vendor) }
        vendor.rows.push(m)
        vendor.total++
        if (m.enabled) { vendor.enabled++; totalEnabled++ }
      }
      const current = family ? byVendor.get(family) : null
      const scoped = status === 'enabled' ? chat.filter(m => m.enabled) : current ? current.rows : chat
      const visible = term ? scoped.filter(m => `${vendorLabel(m.family, t)} ${m.family} ${m.id}`.toLowerCase().includes(term)) : scoped
      const heading = current ? current.label : status === 'enabled' ? t('enabled') : t('allModels')
      const countText = current ? `${current.enabled}/${current.total}` : status === 'enabled' ? `${totalEnabled}` : `${totalEnabled}/${chat.length}`
      const canEnable = visible.some(m => !m.enabled), canDisable = visible.some(m => m.enabled)
      const applyAll = enabled => {
        const ids = visible.filter(m => m.enabled !== enabled).map(m => m.id)
        if (ids.length) void change({ action: 'models-enabled', ids, enabled })
      }
      const railButton = (label, glyph, counts, pressed, onClick) => h('button', { type: 'button', className: 'vendorBtn', 'aria-pressed': pressed, onClick, title: label },
        glyph, span('vendorName', label), span('vendorCounts', counts))
      const setVendor = name => setFilters({ ...filters, family: name, status: '' })
      const open = id => { setReturnId(id); setSelectedModel(id) }
      return div('modelBrowser',
        h('aside', { className: 'vendorRail', 'aria-label': t('vendorGroup') },
          railButton(t('allModels'), span('vendorLogo', icon('account', 17)), [h('b', { key: 'enabled' }, totalEnabled), `/${chat.length}`], !current && status !== 'enabled',
            () => setFilters({ ...filters, family: '', status: '' })),
          railButton(t('enabled'), span('vendorLogo', icon('checkCircle', 17)), h('b', null, totalEnabled), status === 'enabled',
            () => setFilters({ ...filters, family: '', status: 'enabled' })),
          span('vendorRule'),
          ...vendors.map(v => railButton(v.label, h(VendorMark, { key: v.name, family: v.name }), [h('b', { key: 'enabled' }, v.enabled), `/${v.total}`],
            current?.name === v.name, () => setVendor(v.name)))),
        div('modelPane',
          div('modelPaneHead',
            div('modelPaneTitle',
              current ? h(VendorMark, { family: current.name }) : span('vendorLogo', icon(status === 'enabled' ? 'checkCircle' : 'account', 17)),
              h('h4', null, heading), span('paneCount', null, countText),
              h('button', { type: 'button', className: 'metaButton paneHelp', 'aria-label': t('help'), 'aria-expanded': help, title: t('help'), onClick: () => showHelp(!help) }, icon('info', 14))),
            div('paneActions',
              button(t('selectAll'), () => applyAll(true), 'text small paneAction', null, { disabled: !canEnable }),
              button(t('clearSelection'), () => applyAll(false), 'text small paneAction', null, { disabled: !canDisable }))),
          div('modelSearchRow',
            div('searchBox', icon('search', 15), h('input', { type: 'search', 'aria-label': t('search'), placeholder: t('search'),
              value: query, onChange: e => setFilters({ ...filters, query: e.target.value }) })),
            !!query && span('matchCount', `${t('matches')} ${visible.length}`),
            !!query && button(null, () => setFilters({ ...filters, query: '' }), 'text icon paneAction', 'close', { 'aria-label': t('clearSearch'), title: t('clearSearch') })),
          h('div', { className: 'modelRows', ref: rowsRef },
            help && div('helpBox', h('p', null, t('scope'))),
            visible.length ? visible.map(m => h(ModelItem, { key: m.id, m, t, change, onOpen: open, autoFocus: m.id === returnId })) :
              emptyBox('search', t('empty'), null, query ? button(t('clearSearch'), () => setFilters({ ...filters, query: '' }), 'outline small') : null))))
    }

    function Media({ state, t, change, navigate }) {
      const cards = ['image', 'video'].map(kind => {
        const rows = state.models.filter(m => m.kind === kind)
        const models = rows.filter(m => m.enabled)
        const disabled = rows.filter(m => !m.enabled)
        const label = t(kind + 'Task')
        const selected = state[kind + 'Model']
        const available = models.some(m => m.id === selected)
        const options = [['', t('off')], ...models.map(m => [m.id, m.id])]
        if (selected && !available) options.push([selected, `${selected} (${t('unavailable')})`])
        const restore = disabled.map(m => h('div', { key: m.id, className: 'disabledModel' }, muted(m.id),
          button(t('restore'), () => change({ action: 'model', id: m.id, patch: { enabled: true } }), 'text small', null,
            { 'aria-label': `${t('restore')} ${m.id}` })))
        return h('section', { key: kind, className: `mediaCard${available ? ' selected' : ''}` },
          span('mediaGlyph', icon(kind, 19)), h('h4', null, label), h('p', null, t(kind + 'Hint')),
          div('mediaSelect', models.length || selected ? select(label, selected, options, id => change({ action: 'media', kind, id })) : muted(t('noMedia'))),
          !!disabled.length && div('disabledModels', ...restore))
      })
      const callout = div('linkPanel',
        div('tight grow', h('h4', null, t('inputTitle')), h('p', null, t('inputHelp'))),
        button(t('editModels'), () => navigate('models'), 'outline', 'models'))
      return div('stack', div('', pageHead(t('mediaTitle'), t('mediaHelp')), div('mediaGrid', ...cards)), callout)
    }

    function Network({ state, t, change, busy, busyAction }) {
      const probes = state.probes ?? {}
      const test = origin => change({ action: 'latency', ...(origin ? { origin } : {}) })
      const rows = state.origins.map((origin, i) => {
        const selected = state.origin === origin
        const host = origin.slice(8)
        const result = probes[origin]
        const kindLabel = t(i === 0 ? 'primary' : i === 2 ? 'cf' : 'direct')
        const switchAction = selected
          ? badge(t('currentLine'))
          : button(t('connect'), () => change({ action: 'origin', origin }), 'outline small', null, { 'aria-label': `${t('connect')}: ${host}` })
        const testTime = result && h('span', { className: 'testTime', title: new Date(result.at).toLocaleString() },
          new Date(result.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }))
        return h('div', { key: origin, className: `route${selected ? ' current' : ''}` },
          span(`radioMark${selected ? ' on' : ''}`, selected && icon('check', 12)),
          div('routeCopy', div('routeName', h('strong', null, host), span('routeTag', null, kindLabel))),
          h('div', { className: 'routeResult', 'aria-live': 'polite' },
            result ? h('strong', { className: result.ok ? 'latencyValue good' : 'latencyError' }, probeMessage(result, t)) : span('latencyNone', null, t('notTested')),
            testTime),
          div('routeActions',
            button(null, () => test(origin), 'text icon', 'pulse', { title: `${t('testOne')}: ${host}`, 'aria-label': `${t('testOne')}: ${host}`, disabled: busy }),
            switchAction))
      })
      const head = pageHead(t('networkTitle'), t('networkSubtitle'),
        button(busyAction === 'latency' ? t('testing') : t('testAll'), () => test(), 'solid', 'pulse', { disabled: busy }))
      const note = div('networkNote', icon('info', 14), h('p', null, t('probeNote')))
      return div('stack', div('', head, div('panel', ...rows)), note)
    }

    function Panel({ t }) {
      const [state, set] = useState(null), [busyAction, setBusyAction] = useState(''), [error, fail] = useState('')
      const busy = !!busyAction
      const [tab, go] = useState('account'), [filters, setFilters] = useState({})
      const lock = useRef(false), [notice, note] = useState('')
      useEffect(() => {
        if (!notice) return
        const timer = setTimeout(() => note(''), 1600)
        return () => clearTimeout(timer)
      }, [notice])
      function navigate(id) { if (!lock.current && state) { go(id); fail(''); note('') } }
      async function change(input) {
        if (lock.current) return false
        lock.current = true; setBusyAction(input.action); fail(''); note('')
        try {
          const response = await fetch('/mossbridge/api/settings', { method: 'POST', credentials: 'same-origin',
            headers: { 'content-type': 'application/json' }, body: JSON.stringify({ active: state?.active, ...input }) })
          const data = await response.json()
          if (!response.ok || !data.value) { fail(data.error || t('failed')); return false }
          set(data.value)
          if (data.value.active !== state?.active || data.value.origin !== state?.origin ||
            (filters.family && !data.value.models.some(m => m.kind === 'chat' && m.family === filters.family))) setFilters({})
          if (input.action === 'add') go('models')
          if (!data.value.error) {
            if (input.action === 'latency') note('probed')
            else if (input.action === 'refresh') note('refreshed')
            else if (input.action !== 'status') note('saved')
          }
          return data.value
        } catch { fail(t('failed')); return false }
        finally { lock.current = false; setBusyAction('') }
      }
      useEffect(() => { void change({ action: 'status' }) }, [])
      const refresh = () => change({ action: 'refresh' })
      const active = state?.accounts.find(x => x.id === state.active)
      const chat = state?.models.filter(m => m.kind === 'chat') ?? []
      const props = { t, state, active, navigate, change, refresh, chat, filters, setFilters, busy, busyAction }
      const pages = { account: Overview, keys: Keys, models: Models, media: Media, network: Network }
      const needKey = !active && (tab === 'models' || tab === 'media')
      return h('section', { className: 'msb', 'aria-label': 'MOSSBRIDGE' }, h('style', null, css),
        h('div', { className: 'announce', role: 'status', 'aria-live': 'polite' },
          (busy || notice) && div('notice', busy ? h('progress', { 'aria-label': t('wait') }) : icon('check', 15), t(busy ? 'wait' : notice))),
        h(Header, { ...props, tab, busy }),
        (error || state?.error) && h('div', { className: 'alert', role: 'alert' }, h('span', { className: 'grow' }, error || state.error), button(t('retry'), refresh, 'outline small', 'refresh', { disabled: busy })),
        state && h('fieldset', { className: 'body', disabled: busy, 'aria-busy': busy, 'aria-label': t(tab), key: tab },
          needKey ? emptyBox('keys', t(state.accounts.length ? 'choose' : 'start'), t(state.accounts.length ? 'chooseHelp' : 'welcome'),
            button(t(state.accounts.length ? 'keys' : 'addKey'), () => navigate('keys'), 'solid', 'keys')) :
            h(pages[tab], { ...props, key: tab === 'models' ? state.active : tab })))
    }
    return { inject: ['slots', 'locale'], apply(ctx) {
      ctx.effect(() => ctx.locale.register(locale, { zh, en }), 'MOSSBRIDGE settings translations')
      ctx.slots.inject('settings.section', () => ctx.slots.register({ name: 'settings.section', id: ns, label: 'MOSSBRIDGE', order: 44, locale }, Panel))
    } }
  },
})
