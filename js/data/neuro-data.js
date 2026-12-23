/* ============================================================
 * 《人的原理》领域数据层（一）
 * 92 神经元的元数据：18 输入特征 + 28+28 隐藏 + 18 输出
 * 18 张刺激卡：分布式输入向量 + 默认奖惩 + 即时"身体/环境后果"
 *
 * 设计说明（科普口径）：
 *  - 网络权重初始全部接近 0 且正负混杂 = 混乱的婴儿神经连接；
 *  - 刺激卡的 resp 不是写死的"性格结局"，而是该刺激在正常身体/环境中
 *    会引发的即时初级后果（奶→满足、巨响→警报、拥抱→安抚），
 *    相当于婴儿的身体自带的价值系统；神经网络要通过学习自己逼近它，
 *    并因共享特征与重复经历产生泛化、关联与个体差异。
 * ============================================================ */
(function () {
  'use strict';
  const HP = (window.HP = window.HP || {});
  HP.Data = HP.Data || {};

  /* ---------------- 输入层：18 个刺激特征神经元 ---------------- */
  const inputGroups = {
    sense: { name: '感官信号', color: '#FF8A5C', desc: '眼睛、耳朵、皮肤、舌头收到的世界' },
    body: { name: '身体信号', color: '#4CAF7D', desc: '来自身体内部的饥饿、疼痛、温暖与困倦' },
    relation: { name: '关系与心理信号', color: '#8B6FE8', desc: '人与人之间的呼唤、肯定、否定、分离与鼓励' }
  };

  const inputs = [
    { id: 'face', group: 'sense', glyph: '脸', name: '人脸与目光',
      kid: '一张看着你的脸，眼睛好像会说话',
      advanced: '面孔与直视目光是婴儿最早偏好的社会性刺激，承载身份识别、情绪参照与共同注意。被稳定注视的婴儿更早学会阅读他人情绪。',
      ai: '相当于输入中权重很高的视觉 token，能显著改变后续全部表征。' },
    { id: 'sound', group: 'sense', glyph: '声', name: '柔和声响',
      kid: '温柔的说话声、清脆铃声和睡前故事',
      advanced: '语音、语调与环境声经听觉通路进入；夸张起伏的"妈妈语"和韵律为婴儿提供情绪与边界线索。',
      ai: '类似输入序列中的声音/语言特征通道。' },
    { id: 'loud', group: 'sense', glyph: '响', name: '巨响与怒吼',
      kid: '很响、很突然的声音，会让小宝宝心里一紧',
      advanced: '高强度突发声与愤怒语调会触发杏仁核警报和惊跳反射，属于近乎无条件的威胁信号。',
      ai: '相当于把"危险"特征通道瞬间拉满的强输入。' },
    { id: 'touch', group: 'sense', glyph: '触', name: '温柔触觉',
      kid: '拥抱、轻拍和抚摸，皮肤也会说话',
      advanced: '温柔触觉与迷走神经、催产素系统相关，可降低皮质醇与心率，是依恋形成和情绪安抚的核心通道。',
      ai: '一种高带宽输入，会同时点亮多个隐藏表征。' },
    { id: 'taste', group: 'sense', glyph: '味', name: '味道与食物',
      kid: '奶的香味，和吃饱以后的满足',
      advanced: '甜味与乳汁是典型的初级强化物；喂养同时提供营养、触觉、目光与依恋互动，是最早的"关系课堂"。',
      ai: '自带高奖励值的训练样本。' },
    { id: 'novel', group: 'sense', glyph: '新', name: '新鲜景象',
      kid: '没见过的玩具、光影和小地方',
      advanced: '新异刺激会激活方位反射与多巴胺新颖性反应，唤起好奇和探索，是认知成长与开放性的燃料。',
      ai: '类似新颖但可理解的输入，驱动表征继续扩展。' },

    { id: 'hunger', group: 'body', glyph: '饿', name: '饥饿',
      kid: '肚子空空、咕咕叫的感觉',
      advanced: '低血糖信号与胃收缩共同形成饥饿驱力，是觅食、哭闹和寻求照料的内在动机源。',
      ai: '来自系统内部的状态变量，类似本体感知输入。' },
    { id: 'fatigue', group: 'body', glyph: '困', name: '困倦',
      kid: '眼皮重重的，想要睡觉',
      advanced: '腺苷累积带来睡眠压力；睡眠中海马与皮层会回放白天经历、巩固重要连接。',
      ai: '类似训练结束后的离线整合与权重整理。' },
    { id: 'pain', group: 'body', glyph: '痛', name: '疼痛',
      kid: '摔倒、磕碰时尖尖的不舒服',
      advanced: '伤害性信号经痛觉通路迅速触发回避、哭泣与学习，疼痛是保护身体的"严厉老师"。',
      ai: '极高损失信号，会快速改写相关通路。' },
    { id: 'warmth', group: 'body', glyph: '暖', name: '温暖舒适',
      kid: '被软软包住，暖暖的，很安全',
      advanced: '适宜温度与被包裹感激活安全/安抚通路，与温柔触觉共同构成"安全基地"的身体基础。',
      ai: '持续存在的低强度正奖励背景。' },
    { id: 'motion', group: 'body', glyph: '摇', name: '轻摇慢晃',
      kid: '被轻轻摇着、慢慢走着',
      advanced: '规律的前庭刺激（轻摇、怀抱走动）对婴儿有镇静作用，并促进平衡感与运动发展。',
      ai: '周期性输入，帮助系统进入稳定节律。' },
    { id: 'discomfort', group: 'body', glyph: '适', name: '身体不适',
      kid: '尿布湿湿的、太热或者痒痒',
      advanced: '潮湿、冷热、瘙痒等不适会提高唤醒与哭闹；若长期得不到回应，压力激素水平会持续偏高。',
      ai: '持续的负向内部状态，等待环境把它消除。' },

    { id: 'callname', group: 'relation', glyph: '名', name: '呼唤名字',
      kid: '有人叫你的名字，说明你被看见了',
      advanced: '名字是自我意识与共同注意的锚点；被稳定、温暖地呼唤，促进自我表征与安全依恋。',
      ai: '高度个性化的输入 token，会绑定与"自我"有关的表征。' },
    { id: 'praise', group: 'relation', glyph: '赞', name: '表扬肯定',
      kid: '"你刚才很努力，做到啦！"',
      advanced: '指向努力、策略与具体细节的表扬能提升自我效能和成长型思维；只夸"你真聪明"反而可能让人害怕失败。',
      ai: '高质量奖励信号，强化刚刚发生的行为路径。' },
    { id: 'criticize', group: 'relation', glyph: '批', name: '批评否定',
      kid: '很凶地说"你怎么又做错了"',
      advanced: '频繁、羞辱性的否定会激活威胁与羞耻系统，抑制探索，并让孩子形成"我不够好"的核心信念。',
      ai: '强负奖励，会压制相关输出路径，也可能让网络过度收敛到"服从"。' },
    { id: 'separation', group: 'relation', glyph: '别', name: '离开与分离',
      kid: '熟悉的人忽然不见了',
      advanced: '照料者离开会激活依恋行为系统（寻找、哭泣）；可预测的告别、兑现的回归帮助建立客体永久性与基本信任。',
      ai: '关键上下文缺失，系统进入高不确定状态。' },
    { id: 'mimic', group: 'relation', glyph: '仿', name: '同步模仿',
      kid: '有人学你的表情和动作，像照镜子',
      advanced: '镜像神经元系统与模仿、共情有关；照料者镜像式回应婴儿的表情，帮助孩子理解自己的情绪并发展自我。',
      ai: '输入与输出成对出现，类似自监督/对比学习信号。' },
    { id: 'encourage', group: 'relation', glyph: '励', name: '鼓励探索',
      kid: '"大胆试一试，我在旁边陪着你"',
      advanced: '在安全基地支持下探索（依恋理论中的安全基地现象）能提升胜任感、开放性与抗挫折韧性。',
      ai: '在安全约束下鼓励尝试新路径，防止网络过早收敛。' }
  ];

  /* ---------------- 输出层：9 情绪 + 9 行为倾向 ---------------- */
  const outputGroups = {
    emotion: { name: '情绪状态', color: '#F5B544' },
    action: { name: '行为倾向', color: '#4C6FFF' }
  };

  const outputs = [
    { id: 'joy', group: 'emotion', valence: 1, glyph: '喜', name: '愉悦',
      kid: '心里亮亮的，想要笑', high: '由衷的快乐、满足与笑声', low: '平淡，提不起劲' },
    { id: 'trust', group: 'emotion', valence: 1, glyph: '安', name: '安全依恋',
      kid: '知道有人会稳稳接住你', high: '深度安全、被爱与可依靠的感觉', low: '不安，觉得没有人可以依靠' },
    { id: 'fear', group: 'emotion', valence: -1, glyph: '怕', name: '恐惧',
      kid: '心里紧紧的，想躲起来', high: '强烈警报、害怕与逃跑冲动', low: '放松，不觉得有危险' },
    { id: 'anger', group: 'emotion', valence: -1, glyph: '怒', name: '愤怒',
      kid: '心里有一团火，想反抗', high: '被阻挡或被伤害后的愤怒与攻击冲动', low: '平和，能容忍挫折' },
    { id: 'sad', group: 'emotion', valence: -1, glyph: '悲', name: '悲伤',
      kid: '心里下起雨，想哭', high: '失落、无助与退缩', low: '情绪上扬，有活力' },
    { id: 'surprise', group: 'emotion', valence: 0, glyph: '奇', name: '惊讶好奇',
      kid: '咦？这是什么呀？', high: '被新异事物抓住注意力，充满好奇', low: '对周围缺乏兴趣' },
    { id: 'disgust', group: 'emotion', valence: -1, glyph: '恶', name: '厌恶',
      kid: '皱起眉头，想把它推开', high: '对有害或不适刺激的排斥', low: '接纳，不排斥' },
    { id: 'shame', group: 'emotion', valence: -1, glyph: '羞', name: '羞耻内疚',
      kid: '想藏起来，觉得是自己不好', high: '被否定后的羞耻、内疚与自我缩小', low: '能够接纳自己，不怕犯错' },
    { id: 'calm', group: 'emotion', valence: 1, glyph: '静', name: '平静',
      kid: '像没有风的湖面', high: '稳定、放松、可以自我调节', low: '躁动，情绪起伏很大' },

    { id: 'approach', group: 'action', valence: 1, glyph: '近', name: '趋近靠近',
      kid: '想靠近那个人、那个东西', high: '主动靠近，寻求连接', low: '保持距离，不主动' },
    { id: 'smile', group: 'action', valence: 1, glyph: '笑', name: '微笑发笑',
      kid: '嘴角上扬，咯咯笑出声', high: '明显的笑容与积极回应', low: '不笑，面无表情' },
    { id: 'cry', group: 'action', valence: -1, glyph: '哭', name: '哭泣呼救',
      kid: '用哭声叫人来帮忙', high: '高强度哭泣与呼救', low: '安静，能用其他方式表达' },
    { id: 'explore_act', group: 'action', valence: 1, glyph: '探', name: '探索尝试',
      kid: '摸一摸，试一试，再来一次', high: '主动探索，遇到困难也愿意坚持', low: '不敢尝试，很容易放弃' },
    { id: 'avoid', group: 'action', valence: -1, glyph: '逃', name: '回避逃跑',
      kid: '赶紧躲开，或者僵住不动', high: '回避、逃跑或僵住', low: '能够面对情境' },
    { id: 'attack', group: 'action', valence: -1, glyph: '击', name: '攻击反抗',
      kid: '伸手打人、摔东西、大喊', high: '攻击与对抗行为', low: '能用语言表达，能等待' },
    { id: 'comply', group: 'action', valence: 0, glyph: '顺', name: '顺从配合',
      kid: '听话，照大人说的做', high: '高度顺从（可能是合作，也可能是害怕）', low: '有自己的主张或出现对抗' },
    { id: 'share', group: 'action', valence: 1, glyph: '合', name: '分享合作',
      kid: '愿意一起玩、轮流和分享', high: '分享、轮流、合作等亲社会行为', low: '独占，难以合作' },
    { id: 'withdraw', group: 'action', valence: -1, glyph: '缩', name: '退缩封闭',
      kid: '把自己关起来，不说话也不玩', high: '退缩、封闭，甚至习得性无助', low: '愿意向外连接和参与' }
  ];

  /* ---------------- 刺激卡（18 张） ----------------
   * kind: nurture 滋养 / explore 探索 / stress 压力 / bond 关系
   * vec: 输入特征强度（未列出的特征为 0）
   * reward: 该经历的全局奖惩信号 [-1,1]
   * resp: 即时后果目标模式（输出 id -> 0..1），作为输出层学习的"体验目标"
   */
  const stimuli = [
    { id: 'hug', kind: 'nurture', glyph: '抱', name: '温柔拥抱',
      vec: { touch: 1.0, warmth: 0.8, motion: 0.2, callname: 0.15 }, reward: 0.6,
      resp: { joy: 0.78, trust: 0.92, calm: 0.68, approach: 0.78, smile: 0.55, share: 0.5, fear: 0.06, sad: 0.1, cry: 0.08, withdraw: 0.06, avoid: 0.06 },
      kidTip: '一个稳稳的拥抱，会让宝宝的警报解除。', learnNote: '安全依恋 · 触觉安抚 · 催产素' },
    { id: 'soothe', kind: 'nurture', glyph: '慰', name: '轻声安慰',
      vec: { sound: 0.85, callname: 0.55, warmth: 0.35, touch: 0.2 }, reward: 0.5,
      resp: { trust: 0.72, joy: 0.55, calm: 0.72, approach: 0.6, cry: 0.12, fear: 0.08, sad: 0.18 },
      kidTip: '温柔的声音在说：别怕，我在这里。', learnNote: '情绪调节 · 共同调节 · 依恋' },
    { id: 'feed', kind: 'nurture', glyph: '奶', name: '喂奶与美食',
      vec: { taste: 1.0, hunger: 0.75, warmth: 0.25 }, reward: 0.7,
      resp: { joy: 0.9, calm: 0.58, trust: 0.42, approach: 0.5, smile: 0.45, cry: 0.05, anger: 0.08 },
      kidTip: '甜甜的奶让肚子舒服，也让宝宝记住"喂养我的人"。', learnNote: '初级强化物 · 经典条件反射' },
    { id: 'gaze', kind: 'bond', glyph: '视', name: '微笑对视',
      vec: { face: 1.0, mimic: 0.35, praise: 0.15 }, reward: 0.45,
      resp: { joy: 0.72, trust: 0.78, smile: 0.85, approach: 0.58, surprise: 0.3 },
      kidTip: '四目相对、互相微笑，是最早的"双人舞"。', learnNote: '共同注意 · 社会性微笑 · 依恋' },
    { id: 'call', kind: 'bond', glyph: '名', name: '呼唤名字',
      vec: { callname: 1.0, sound: 0.55, face: 0.3 }, reward: 0.35,
      resp: { joy: 0.55, trust: 0.62, approach: 0.62, smile: 0.45, surprise: 0.28 },
      kidTip: '一次次被叫到名字，孩子慢慢知道"我是谁"。', learnNote: '自我意识 · 名字反应' },
    { id: 'pat', kind: 'nurture', glyph: '拍', name: '轻拍摇晃',
      vec: { touch: 0.7, motion: 0.85, warmth: 0.45, fatigue: 0.25 }, reward: 0.4,
      resp: { calm: 0.78, trust: 0.6, cry: 0.1, fear: 0.05 },
      kidTip: '有节奏的轻拍和摇晃，像回到小小的摇篮。', learnNote: '前庭觉 · 安抚反射 · 睡眠' },
    { id: 'play', kind: 'explore', glyph: '玩', name: '新玩具',
      vec: { novel: 1.0, face: 0.25, encourage: 0.3 }, reward: 0.55,
      resp: { joy: 0.8, surprise: 0.72, explore_act: 0.78, approach: 0.55, smile: 0.62, share: 0.55 },
      kidTip: '新玩具会点亮"咦，让我看看"的好奇心。', learnNote: '新颖性 · 探索驱力 · 认知发展' },
    { id: 'imitate', kind: 'bond', glyph: '仿', name: '模仿宝宝',
      vec: { mimic: 1.0, face: 0.6, sound: 0.25 }, reward: 0.5,
      resp: { joy: 0.82, smile: 0.82, trust: 0.58, approach: 0.5, surprise: 0.35, share: 0.66 },
      kidTip: '你吐舌头，他也吐舌头——这是在确认"我们一样"。', learnNote: '镜像神经元 · 模仿学习 · 共情' },
    { id: 'explore', kind: 'explore', glyph: '试', name: '鼓励探索',
      vec: { encourage: 1.0, novel: 0.65, face: 0.3 }, reward: 0.6,
      resp: { surprise: 0.66, explore_act: 0.92, joy: 0.7, approach: 0.46, trust: 0.55, share: 0.42 },
      kidTip: '知道身后有安全的怀抱，才敢走向更大的世界。', learnNote: '安全基地 · 自我效能 · 开放性' },
    { id: 'story', kind: 'nurture', glyph: '事', name: '睡前故事',
      vec: { sound: 0.9, warmth: 0.6, touch: 0.25, fatigue: 0.45 }, reward: 0.45,
      resp: { calm: 0.82, trust: 0.58, joy: 0.46, smile: 0.3 },
      kidTip: '故事、暖光和你的声音，会变成"该安心睡觉了"的信号。', learnNote: '睡眠仪式 · 听觉记忆 · 安全感' },
    { id: 'praise', kind: 'bond', glyph: '夸', name: '表扬努力',
      vec: { praise: 1.0, encourage: 0.55, face: 0.4, callname: 0.25 }, reward: 0.7,
      resp: { joy: 0.86, trust: 0.66, explore_act: 0.58, comply: 0.5, smile: 0.62, share: 0.5, shame: 0.05, fear: 0.08 },
      kidTip: '夸"你很努力"而不是只夸"你真聪明"，孩子更敢挑战。', learnNote: '正强化 · 成长型思维 · 自我效能' },
    { id: 'scold', kind: 'stress', glyph: '斥', name: '大声训斥',
      vec: { loud: 1.0, criticize: 0.9, face: 0.35 }, reward: -0.6,
      resp: { fear: 0.82, shame: 0.72, anger: 0.5, withdraw: 0.56, cry: 0.52, avoid: 0.52, comply: 0.46, attack: 0.3, joy: 0.06, trust: 0.12, approach: 0.06, smile: 0.03, calm: 0.06, explore_act: 0.08 },
      kidTip: '吼叫会让大脑先进入"防御"，而不是"学习"。', learnNote: '威胁反应 · 羞耻 · 惩罚的副作用' },
    { id: 'thunder', kind: 'stress', glyph: '雷', name: '突然巨响',
      vec: { loud: 1.0 }, reward: -0.5,
      resp: { fear: 0.92, surprise: 0.62, avoid: 0.66, cry: 0.46, withdraw: 0.4, disgust: 0.3, calm: 0.05, joy: 0.08 },
      kidTip: '轰隆！小宝宝可能被吓哭，这时一个拥抱比"别怕"更有用。', learnNote: '非条件恐惧 · 惊跳反射 · 情绪条件反射' },
    { id: 'hurt', kind: 'stress', glyph: '摔', name: '摔倒疼痛',
      vec: { pain: 1.0, discomfort: 0.7, loud: 0.25 }, reward: -0.6,
      resp: { fear: 0.76, cry: 0.82, sad: 0.52, avoid: 0.5, anger: 0.24, disgust: 0.55, calm: 0.08 },
      kidTip: '疼了会哭，哭是在发出"请帮帮我"的信号。', learnNote: '痛觉 · 保护性回避 · 安抚修复' },
    { id: 'leave', kind: 'stress', glyph: '离', name: '冷漠离开',
      vec: { separation: 1.0 }, reward: -0.35,
      resp: { sad: 0.72, withdraw: 0.62, cry: 0.46, trust: 0.24, approach: 0.14, anger: 0.22, fear: 0.3 },
      kidTip: '如果发出的声音一直没人回应，宝宝会慢慢安静下来——不是懂事，是失望。', learnNote: '依恋剥夺 · 习得性无助 · 回避型依恋' },
    { id: 'deny', kind: 'stress', glyph: '夺', name: '强行制止',
      vec: { separation: 0.5, criticize: 0.35, loud: 0.25 }, reward: -0.4,
      resp: { anger: 0.62, attack: 0.46, cry: 0.56, comply: 0.36, fear: 0.34, sad: 0.3, disgust: 0.42 },
      kidTip: '手里的东西被一把夺走，孩子第一反应常常是愤怒和哭闹。', learnNote: '挫折 · 攻击线索 · 规则教育的方式' },
    { id: 'label', kind: 'stress', glyph: '签', name: '否定贴标签',
      vec: { criticize: 1.0, loud: 0.25, callname: 0.2 }, reward: -0.6,
      resp: { shame: 0.82, withdraw: 0.72, fear: 0.56, sad: 0.56, explore_act: 0.14, joy: 0.05, trust: 0.16, anger: 0.2 },
      kidTip: '总被大人说成“胆小”“不聪明”的孩子，会慢慢长成标签的样子。', learnNote: '标签效应 · 羞耻 · 自我概念' },
    { id: 'ignore', kind: 'stress', glyph: '忽', name: '忽视求助',
      vec: { separation: 0.85, discomfort: 0.35 }, reward: -0.25,
      resp: { sad: 0.66, cry: 0.62, withdraw: 0.56, trust: 0.3, anger: 0.26, approach: 0.2 },
      kidTip: '哭了很久都没有人来，哭声会越来越小，心门也会。', learnNote: '回应性 · 焦虑/回避型依恋 · 情绪忽视' }
  ];

  /* ---------------- 导出与工具 ---------------- */
  const INPUT_IDS = inputs.map(function (n) { return n.id; });
  const OUTPUT_IDS = outputs.map(function (n) { return n.id; });
  const inputIndex = {};
  INPUT_IDS.forEach(function (id, i) { inputIndex[id] = i; });
  const outputIndex = {};
  OUTPUT_IDS.forEach(function (id, i) { outputIndex[id] = i; });
  const stimulusById = {};
  stimuli.forEach(function (s) { stimulusById[s.id] = s; });

  // 把刺激 id / 刺激对象 / 特征对象 / 数组统一转成 18 维输入数组
  function toInputVector(input) {
    const v = new Array(INPUT_IDS.length).fill(0);
    if (input === null || input === undefined) return v;
    if (Array.isArray(input)) {
      for (let i = 0; i < INPUT_IDS.length; i++) v[i] = Number(input[i]) || 0;
      return v;
    }
    let vec = input;
    if (typeof input === 'string') {
      const card = stimulusById[input];
      if (!card) throw new Error('未知刺激 id: ' + input);
      vec = card.vec;
    } else if (input.vec && typeof input.vec === 'object' && !Array.isArray(input.vec)) {
      vec = input.vec;
    }
    if (vec && typeof vec === 'object') {
      Object.keys(vec).forEach(function (k) {
        if (inputIndex[k] !== undefined) v[inputIndex[k]] = Number(vec[k]) || 0;
      });
    }
    return v;
  }

  // 把稀疏 resp 转成完整 18 维目标向量；未指定输出给 baseline 低水平压力
  function toTargetVector(resp, baseline) {
    const base = baseline === undefined ? 0.22 : baseline;
    const t = new Array(OUTPUT_IDS.length).fill(base);
    if (resp) {
      Object.keys(resp).forEach(function (k) {
        if (outputIndex[k] !== undefined) t[outputIndex[k]] = Number(resp[k]);
      });
    }
    return t;
  }

  HP.Data.neuro = {
    SIZES: [INPUT_IDS.length, 28, 28, OUTPUT_IDS.length],
    inputs: inputs,
    outputs: outputs,
    inputGroups: inputGroups,
    outputGroups: outputGroups,
    stimuli: stimuli,
    INPUT_IDS: INPUT_IDS,
    OUTPUT_IDS: OUTPUT_IDS,
    inputIndex: inputIndex,
    outputIndex: outputIndex,
    stimulusById: stimulusById,
    toInputVector: toInputVector,
    toTargetVector: toTargetVector
  };
})();
