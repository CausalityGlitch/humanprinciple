/* ============================================================
 * 《人的原理》学习数据（Task 7 / Task 9 / AC-5 / AC-6 / AC-15）
 *
 * 1) scripts：六个确定性成长剧本。
 *    红线（AC-15）：剧本只允许包含刺激 id、出现权重（频率）、
 *    年龄段 trial 配比与介绍性文案；严禁出现性格/信念/价值观/结果字段。
 *    性格结局只能由 HP.Profile 从学成权重与历史中计算。
 *
 * 2) experiments：巴甫洛夫经典条件反射、小毛兔情绪泛化的声明式分步协议，
 *    由 HP.ExperimentRunner 解释执行；曲线参数在 EXPERIMENT_TUNING 固化。
 * ============================================================ */
(function () {
  'use strict';
  const HP = (window.HP = window.HP || {});

  /* 实验曲线标定（tests/bench-growth.html 实测后固化，修改需重跑自测） */
  const EXPERIMENT_TUNING = {
    version: 1,
    pavlov: {
      seed: 777,
      baselineProbe: true,
      foodBuildTrials: 6,
      acquisitionPairings: 16,
      extinctionTrials: 12,
      extinctionEtaScale: 0.45,   // 消退学习放慢，曲线更平滑（初版 1.0 时 2 trial 即触底）
      neutralTarget: { calm: 0.42, surprise: 0.24 },
      neutralBaseline: 0.18,
      recoveryChunks: [
        { ticks: 30, rate: 0.012 },
        { ticks: 30, rate: 0.012 },
        { ticks: 40, rate: 0.012 }
      ]
    },
    rabbit: {
      seed: 20260712,
      // 厌恶回路在近零初值下"点火"较慢（头 8 次配对恐惧仍≈.50），
      // 24 次配对后固定 seed 兔 .917 / 相似 .879 / 小火车 .522 / 铃 .536，泛化扇面成立。
      pairings: 24,
      pairEtaScale: 1.0,
      aversiveStim: 'thunder',
      // 之后只给"相似玩偶"安全经历：在本简化网络里安抚会沿共享表征扩散。
      safeTrials: 6,
      safeProbeEvery: 3,
      safeEtaScale: 0.5,
      safeTarget: { joy: 0.5, trust: 0.45, calm: 0.5, approach: 0.5 },
      safeBaseline: 0.35
    }
  };

  /* 六个剧本统一 200 trials：婴儿 26 / 幼儿 26 / 学龄前 48 / 学龄 100 */
  const SCRIPTS = {
    /* ---------------- 安全型：需求被稳定、温暖地回应，探索被鼓励 ---------------- */
    secure: {
      id: 'secure',
      name: '安全港湾',
      glyph: '安',
      tone: 'green',
      tagline: '需求总能被温柔接住，于是敢出发，也敢回来。',
      hypothesis: '先猜一猜：如果哭泣常被拥抱、探索常被鼓励，这个网络会不会更容易长出"世界安全、我值得被爱"的连接？跑完用数据验证你的猜测。',
      description: '高比例的拥抱、喂养、轻声安慰与陪伴，学龄期加入大量探索、表扬与游戏。压力刺激极少且很快被安抚覆盖。',
      trials: 200,
      stages: [
        { age: 'baby', ageLabel: '婴儿期', trials: 26, mix: [['hug', 4], ['feed', 3], ['soothe', 3], ['pat', 2], ['gaze', 2], ['call', 1]] },
        { age: 'toddler', ageLabel: '幼儿期', trials: 26, mix: [['hug', 3], ['gaze', 3], ['play', 3], ['soothe', 2], ['imitate', 2], ['call', 2], ['story', 1]] },
        { age: 'preschool', ageLabel: '学龄前', trials: 48, mix: [['play', 4], ['explore', 4], ['praise', 3], ['hug', 2], ['imitate', 2], ['story', 2], ['gaze', 2]] },
        { age: 'school', ageLabel: '学龄期', trials: 100, mix: [['explore', 5], ['praise', 4], ['story', 2], ['play', 2], ['call', 2], ['hug', 1], ['imitate', 1]] }
      ]
    },

    /* ---------------- 严厉型：训斥与否定高频，服从才能换来少量肯定 ---------------- */
    harsh: {
      id: 'harsh',
      name: '严厉烙印',
      glyph: '严',
      tone: 'danger',
      tagline: '大声、否定与制止很多，温柔很少；学会先看脸色、先躲开。',
      hypothesis: '先猜一猜：如果"被大声训斥、被贴标签"反复出现，而表达自己常被制止，警报与退缩回路会不会变得特别粗？',
      description: '训斥、贴标签、强行制止与忽视贯穿四个年龄段，只有极少量表扬。注意：这是环境配比的模拟，不代表任何真实父母或孩子。',
      trials: 200,
      stages: [
        { age: 'baby', ageLabel: '婴儿期', trials: 26, mix: [['scold', 3], ['ignore', 3], ['thunder', 2], ['leave', 2], ['deny', 1], ['hug', 1]] },
        { age: 'toddler', ageLabel: '幼儿期', trials: 26, mix: [['scold', 4], ['deny', 3], ['label', 2], ['ignore', 2], ['thunder', 1], ['leave', 1], ['soothe', 1]] },
        { age: 'preschool', ageLabel: '学龄前', trials: 48, mix: [['scold', 5], ['label', 4], ['deny', 3], ['ignore', 2], ['thunder', 1], ['praise', 1]] },
        { age: 'school', ageLabel: '学龄期', trials: 100, mix: [['label', 5], ['scold', 5], ['deny', 3], ['ignore', 2], ['praise', 1]] }
      ]
    },

    /* ---------------- 焦虑矛盾型：回应时好时坏，爱与失去交替 ---------------- */
    anxious: {
      id: 'anxious',
      name: '摇摆回应',
      glyph: '摇',
      tone: 'gold',
      tagline: '有时被紧紧抱住，有时没人回应；亲密和失去都难以预料。',
      hypothesis: '先猜一猜：当温柔与忽视以相近频率出现，网络会不会既渴望靠近、又害怕分离，情绪起伏更大？',
      description: '高浓度安抚与高频忽视/离开随机交替，伴随少量巨响与制止；学龄期仍在"讨好换来关注"和"再次落空"之间摆动。',
      trials: 200,
      stages: [
        { age: 'baby', ageLabel: '婴儿期', trials: 26, mix: [['hug', 3], ['soothe', 3], ['ignore', 3], ['leave', 2], ['pat', 2], ['feed', 2], ['thunder', 1]] },
        { age: 'toddler', ageLabel: '幼儿期', trials: 26, mix: [['hug', 3], ['ignore', 3], ['gaze', 2], ['leave', 2], ['soothe', 2], ['play', 2], ['call', 1], ['thunder', 1]] },
        { age: 'preschool', ageLabel: '学龄前', trials: 48, mix: [['hug', 3], ['ignore', 3], ['leave', 2], ['praise', 2], ['play', 2], ['soothe', 2], ['deny', 1], ['thunder', 1]] },
        { age: 'school', ageLabel: '学龄期', trials: 100, mix: [['ignore', 4], ['hug', 3], ['praise', 3], ['leave', 2], ['call', 2], ['explore', 2], ['deny', 2], ['scold', 1]] }
      ]
    },

    /* ---------------- 忽视型：求助长期落空，需求很少被满足 ---------------- */
    neglect: {
      id: 'neglect',
      name: '寂静角落',
      glyph: '默',
      tone: 'indigo',
      tagline: '哭声很少引来回应，慢慢地，连伸手都变得犹豫。',
      hypothesis: '先猜一猜：当饥饿、不适与哭泣长期得不到回应，网络的趋近与呼救通路会不会因为"没有结果"而变弱？',
      description: '忽视与冷漠离开占比最高，喂养与呼唤稀少，几乎没有游戏、表扬或模仿。这是关于"回应缺失"的简化模拟，而非对任何家庭的评判。',
      trials: 200,
      stages: [
        { age: 'baby', ageLabel: '婴儿期', trials: 26, mix: [['ignore', 5], ['leave', 4], ['feed', 2], ['thunder', 1]] },
        { age: 'toddler', ageLabel: '幼儿期', trials: 26, mix: [['ignore', 5], ['leave', 4], ['feed', 1], ['call', 1], ['pat', 1], ['deny', 1]] },
        { age: 'preschool', ageLabel: '学龄前', trials: 48, mix: [['ignore', 6], ['leave', 4], ['deny', 2], ['label', 1], ['play', 1], ['call', 1]] },
        { age: 'school', ageLabel: '学龄期', trials: 100, mix: [['ignore', 8], ['leave', 5], ['deny', 3], ['label', 2], ['scold', 1], ['praise', 1]] }
      ]
    },

    /* ---------------- 探索型：丰富刺激 + 鼓励 + 安全基地 ---------------- */
    explorer: {
      id: 'explorer',
      name: '辽阔游乐场',
      glyph: '拓',
      tone: 'purple',
      tagline: '新鲜、游戏与"再试一次"很多，身后一直有安全的港湾。',
      hypothesis: '先猜一猜：当新异刺激总与鼓励、愉悦一起出现，新异→探索回路会不会越来越强，开放性变得很高？',
      description: '四个年龄段逐步提高游戏、模仿、探索与表扬的比例，同时保留充足的拥抱与对视作为安全基地，压力刺激极少。',
      trials: 200,
      stages: [
        { age: 'baby', ageLabel: '婴儿期', trials: 26, mix: [['gaze', 3], ['play', 3], ['pat', 2], ['hug', 2], ['feed', 2], ['imitate', 2], ['call', 1]] },
        { age: 'toddler', ageLabel: '幼儿期', trials: 26, mix: [['play', 4], ['imitate', 3], ['explore', 3], ['gaze', 2], ['praise', 2], ['story', 1], ['hug', 1]] },
        { age: 'preschool', ageLabel: '学龄前', trials: 48, mix: [['explore', 6], ['play', 5], ['praise', 4], ['imitate', 3], ['story', 2], ['call', 1]] },
        { age: 'school', ageLabel: '学龄期', trials: 100, mix: [['explore', 8], ['praise', 6], ['play', 4], ['story', 2], ['imitate', 2], ['call', 1]] }
      ]
    },

    /* ---------------- 混乱型：刺激不可预测，正负经验随机交织 ---------------- */
    chaos: {
      id: 'chaos',
      name: '无常万花筒',
      glyph: '乱',
      tone: 'gold',
      tagline: '温柔与巨响、表扬与否定随机到来，世界好像没有稳定规律。',
      hypothesis: '先猜一猜：当 18 种经历以接近均匀的方式随机出现，网络会不会哪条回路都不够稳定，情绪波动偏大？',
      description: '四个年龄段均从全部 18 张刺激卡中按剧本专属随机流均匀抽取，是"不可预测环境"的极端化、确定性模拟。',
      trials: 200,
      stages: [
        { age: 'baby', ageLabel: '婴儿期', trials: 26, mode: 'uniform' },
        { age: 'toddler', ageLabel: '幼儿期', trials: 26, mode: 'uniform' },
        { age: 'preschool', ageLabel: '学龄前', trials: 48, mode: 'uniform' },
        { age: 'school', ageLabel: '学龄期', trials: 100, mode: 'uniform' }
      ]
    }
  };

  const SCRIPT_ORDER = ['secure', 'anxious', 'neglect', 'harsh', 'explorer', 'chaos'];

  /* ============================================================
   * 经典实验协议（HP.ExperimentRunner 解释）
   * 步骤 kind：info（只讲解）/ trial（执行一次学习）/ probe（只探测记录）/ rest（休息衰减）
   * ============================================================ */
  const EXPERIMENTS = {
    /* ---------------- 巴甫洛夫：铃声从"无意义"变成"开饭信号"，再消退与自然恢复 ---------------- */
    pavlov: {
      id: 'pavlov',
      name: '巴甫洛夫的铃声',
      glyph: '铃',
      icon: '铃',
      minutes: 6,
      seed: EXPERIMENT_TUNING.pavlov.seed,
      measure: 'joy',
      measureLabel: '愉悦反应',
      accent: '#F5B544',
      intro: '门铃、下课铃、消息提示音……声音为什么会让我们"条件反射"地产生期待？让一只简化的神经网络小狗，替我们亲历经典条件反射：铃声原本与食物无关，反复与食物一起出现后，铃声单独也能唤起愉悦；之后只摇铃不给食物，反应慢慢消退；休息一段时间后，又会出现一点点"自然恢复"。',
      ethicsNote: '这是无身体、无真实动物的数值模拟；历史上的动物实验仅作为科学史背景，本产品不鼓励任何动物伤害。',
      probes: {
        bell: { vec: { sound: 0.8 } }
      },
      phases: [
        {
          id: 'intro', name: '实验准备',
          steps: [
            { kind: 'info', say: '这是一只由 92 个神经元组成的"数字小狗"。它有和真实学习相似的简化规则：一起放电的连接会增强，结果好的回路会被保留。' },
            { kind: 'info', say: '探测工具"听铃声"只读取网络、不改变网络。观察指标是输出端的"愉悦"强度（0–1）。' }
          ]
        },
        {
          id: 'baseline', name: '① 铃声初响',
          steps: [
            { kind: 'probe', probe: 'bell', measure: 'joy', label: '训练前·铃声', say: '训练前，铃声只是一个普通声响，愉悦反应接近中性基线 0.50。' }
          ]
        },
        {
          id: 'build', name: '② 先认识食物',
          steps: [
            { kind: 'trial', repeat: EXPERIMENT_TUNING.pavlov.foodBuildTrials, present: ['feed'], reward: 0.7, targetResp: 'feed', say: '先喂 6 次"食物"：奶香味、味道信号直接点亮愉悦与平静——这是身体自带的初级反应，不需要学习。' },
            { kind: 'probe', probe: 'bell', measure: 'joy', label: '吃过食物后·铃声', say: '此时铃声还没有和食物配对，单独的铃声仍然不会带来愉悦。' }
          ]
        },
        {
          id: 'acquisition', name: '③ 铃食配对（习得）',
          steps: [
            {
              kind: 'trial', repeat: EXPERIMENT_TUNING.pavlov.acquisitionPairings,
              present: ['bell', 'feed'], reward: 0.7, targetResp: 'feed',
              probe: 'bell', probeEvery: 2, measure: 'joy', probeLabel: '配对后·铃声',
              probeSay: '铃声总是和食物同时出现：声音输入与食物带来的愉悦回路反复共激活，"铃声→愉悦"的连接越来越强。',
              say: '铃声与食物同时出现，食物的初级愉悦反应充当"老师"，把铃声也接到了愉悦回路上。'
            }
          ]
        },
        {
          id: 'extinction', name: '④ 只摇铃不给食物（消退）',
          steps: [
            {
              kind: 'trial', repeat: EXPERIMENT_TUNING.pavlov.extinctionTrials,
              present: ['bell'], reward: 0,
              target: EXPERIMENT_TUNING.pavlov.neutralTarget, targetBaseline: EXPERIMENT_TUNING.pavlov.neutralBaseline,
              etaScale: EXPERIMENT_TUNING.pavlov.extinctionEtaScale,
              probe: 'bell', probeEvery: 1, measure: 'joy', probeLabel: '消退·铃声',
              probeSay: '没有食物，也没有奖励，网络被温和地推向平静/惊讶的中性目标；铃声预测失效，条件反应逐渐减弱（新的学习抑制了旧连接，而不是把记忆擦除）。',
              say: '现在只响铃、不给食物：预测反复落空，条件愉悦逐步消退。'
            }
          ]
        },
        {
          id: 'recovery', name: '⑤ 休息后的自然恢复',
          steps: EXPERIMENT_TUNING.pavlov.recoveryChunks.map(function (c, i) {
            return {
              kind: 'rest', ticks: c.ticks, rate: c.rate,
              probe: 'bell', measure: 'joy', label: '休息后·铃声（' + (i + 1) + '）',
              say: i === 0
                ? '经过一段"休息时间"（简化为连接整体轻微衰减、激活回归中性），再听铃声：消退谷底的反应出现了小幅回弹——这就是自然恢复的雏形。'
                : '继续休息后再次探测：恢复是部分的、暂时的；若重新配对，反应会更快回来。'
            };
          })
        },
        {
          id: 'summary', name: '实验总结',
          steps: [
            { kind: 'info', say: '习得：中性刺激与有意义刺激反复配对后，中性刺激获得预测力；消退不等于删除记忆，而是新的抑制性学习；自然恢复说明旧连接仍在。' },
            { kind: 'info', say: '生活映射：闹钟、提示音、国歌、母校的铃声、让你想起某道菜的气味，都是被"配对"塑造过的信号。广告、社交平台提示音也在使用同样的原理。' }
          ]
        }
      ]
    },

    /* ---------------- 小毛兔：情绪泛化与分化（温和、无恐怖画面） ---------------- */
    rabbit: {
      id: 'rabbit',
      name: '小毛兔的泛化圈',
      glyph: '兔',
      icon: '兔',
      minutes: 5,
      seed: EXPERIMENT_TUNING.rabbit.seed,
      measure: 'fear',
      measureLabel: '恐惧反应',
      accent: '#8B6FE8',
      intro: '被一只突然巨响吓到之后，为什么相似的毛绒玩具也让人有点紧张，而电动小火车不会？这就是"情绪泛化"：共享的神经表征让相似刺激触发同一条警报回路。之后再给相似玩具一些温柔安全的相处，观察这片泛化圈会怎样松动。实验用纯数值的声音事件，没有任何形象的恐怖画面。',
      ethicsNote: '历史背景：1920 年华生（Watson）与雷纳（Rayner）的"小阿尔伯特"实验曾让一名婴儿对白鼠形成恐惧，且未做消除，按今天的研究伦理不可接受——现代研究要求知情同意、最小伤害与事后安抚。本课全程为向量与权重计算，不出现真实动物、伤害或惊悚图像；目的是理解情绪泛化与安抚如何沿共享表征传播，从而更温柔地看待孩子的"胆小"。',
      probes: {
        // 中性毛绒兔：新异 + 柔软触感 + 较强的面孔/眼睛特征（它自己的辨识度）
        rabbit: { vec: { novel: 0.65, touch: 0.3, face: 0.55 } },
        // 相似物：另一只白色毛绒玩偶（共享新异/柔软，但更偏温暖触感、没有面孔特征）
        similar: { vec: { novel: 0.55, touch: 0.55, warmth: 0.4 } },
        // 不相似物：电动小火车（声音 + 运动特征）
        dissimilar: { vec: { sound: 0.3, motion: 0.55 } },
        // 声音对照：铃声
        bell: { vec: { sound: 0.8 } }
      },
      phases: [
        {
          id: 'intro', name: '实验准备',
          steps: [
            { kind: 'info', say: '四位"小客人"：毛绒兔、相似的白毛玩偶、电动小火车、铃声。训练前先测量网络对它们的恐惧值（0–1）。' },
            { kind: 'info', say: '训练事件：毛绒兔出现的同时伴随一次温和但响亮的"雷声"（输入特征 loud=1，身体的初级警报会自然点亮恐惧）。' }
          ]
        },
        {
          id: 'pretest', name: '① 训练前测量',
          steps: [
            { kind: 'probe', probe: 'rabbit', measure: 'fear', label: '训练前·毛绒兔', say: '毛绒兔是中性的，训练前恐惧接近基线。' },
            { kind: 'probe', probe: 'similar', measure: 'fear', label: '训练前·相似玩偶', say: '相似玩偶同样中性。' },
            { kind: 'probe', probe: 'dissimilar', measure: 'fear', label: '训练前·小火车', say: '小火车也不会触发恐惧。' },
            { kind: 'probe', probe: 'bell', measure: 'fear', label: '训练前·铃声', say: '铃声作为声音对照。' }
          ]
        },
        {
          id: 'conditioning', name: '② 兔—巨响配对',
          steps: [
            {
              kind: 'trial', repeat: EXPERIMENT_TUNING.rabbit.pairings,
              present: ['rabbit', EXPERIMENT_TUNING.rabbit.aversiveStim], reward: -0.5, targetResp: EXPERIMENT_TUNING.rabbit.aversiveStim,
              etaScale: EXPERIMENT_TUNING.rabbit.pairEtaScale,
              probe: 'rabbit', probeEvery: 4, measure: 'fear', probeLabel: '配对中·毛绒兔',
              say: '兔子和巨响反复同时出现：毛绒兔的特征与巨响激活的警报回路反复共激活，网络把"新异+柔软+面孔"的组合也接到了恐惧回路上。厌恶回路点火比愉悦慢，所以前几次探测变化很小，需要重复足够多次。'
            }
          ]
        },
        {
          id: 'posttest', name: '③ 训练后泛化扇面',
          steps: [
            { kind: 'probe', probe: 'rabbit', measure: 'fear', label: '训练后·毛绒兔', say: '毛绒兔本身现在能唤起很强的恐惧——它已经成了"预警信号"。' },
            { kind: 'probe', probe: 'similar', measure: 'fear', label: '训练后·相似玩偶', say: '注意：从未和巨响配对过的相似玩偶，恐惧也明显升高了。它和兔子共享"新异+柔软"的神经表征，警报沿共享回路泛化了。' },
            { kind: 'probe', probe: 'dissimilar', measure: 'fear', label: '训练后·小火车', say: '特征差异较大的小火车反应弱得多：泛化沿"相似性"递减，而不是全城警戒。' },
            { kind: 'probe', probe: 'bell', measure: 'fear', label: '训练后·铃声', say: '纯声音铃声与兔子的特征重叠很少，作为对照保持低位。' }
          ]
        },
        {
          id: 'discrimination', name: '④ 温柔经验的扩散',
          steps: [
            {
              kind: 'trial', repeat: EXPERIMENT_TUNING.rabbit.safeTrials, present: ['similar'], reward: 0.25,
              target: EXPERIMENT_TUNING.rabbit.safeTarget, targetBaseline: EXPERIMENT_TUNING.rabbit.safeBaseline,
              etaScale: EXPERIMENT_TUNING.rabbit.safeEtaScale,
              probe: 'similar', probeEvery: EXPERIMENT_TUNING.rabbit.safeProbeEvery, measure: 'fear', probeLabel: '安全相处中·相似玩偶',
              say: '现在让相似玩偶连续多次只带来安全、温暖和好玩，不再有巨响。新的安全经验会沿着共享表征慢慢覆盖警报。'
            },
            { kind: 'probe', probe: 'similar', measure: 'fear', label: '安抚后·相似玩偶', say: '相似玩偶的恐惧明显下降：反复、温和的安全经验可以缩小过度泛化的警戒圈。' },
            { kind: 'probe', probe: 'rabbit', measure: 'fear', label: '安抚后·毛绒兔', say: '再测毛绒兔：在这个极简网络里，安抚会沿共享的"新异+柔软"表征扩散，兔子的恐惧也跟着软化了。真实的情绪分化通常更慢，需要在安全关系中反复、渐进地接触与命名，而不是一次切断；这正是亲子陪伴与专业帮助的意义。' }
          ]
        },
        {
          id: 'summary', name: '实验总结',
          steps: [
            { kind: 'info', say: '泛化是学习的节省：一次受惊后对相似信号保持警惕，有进化意义；但过度泛化会让孩子（和大人）把"像的东西"都当成危险。' },
            { kind: 'info', say: '在这个极简网络里，安全经验也会泛化：温柔的陪伴与反复、渐进的安全接触（配合命名与安抚）能让整片警戒圈一起软化。真实的情绪分化比模型更慢、更依赖安全关系；本实验不是治疗方案，若现实中恐惧显著影响生活，请寻求专业心理工作者帮助。' }
          ]
        }
      ]
    }
  };

  HP.Data = HP.Data || {};
  HP.Data.learn = {
    scripts: SCRIPTS,
    scriptOrder: SCRIPT_ORDER,
    experiments: EXPERIMENTS,
    experimentOrder: ['pavlov', 'rabbit'],
    EXPERIMENT_TUNING: EXPERIMENT_TUNING
  };
})();
