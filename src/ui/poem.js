// 代码诗：沿用参考图 snowmail.js 的结构与语气，名字嵌入 const you 一行
export function buildPoem(name) {
  const safeName = name || '朋友';
  return [
    { code: false, text: '// 北极邮局 · 圣诞特快' },
    { code: true, text: `const you = "${safeName}";` },
    { code: false, text: '' },
    { code: false, text: '// 今夜，驯鹿跑两趟' },
    { code: true, text: 'deer.take("你的烦恼");' },
    { code: true, text: 'deer.bring("满满的好运");' },
    { code: false, text: '' },
    { code: false, text: '// 顺便给明天施个魔法' },
    { code: true, text: 'alarm.snooze("再睡五分钟");' },
    { code: true, text: 'coffee.add("双倍快乐");' },
    { code: true, text: 'wallet.fill("意外之财");' },
    { code: false, text: '' },
    { code: true, text: 'stars.wish(you, "所愿皆成");' },
    { code: true, text: 'santa.send(you, "圣诞快乐！");' },
    { code: false, text: '' },
    { code: false, text: '// 已签收，快乐永久有效' },
  ];
}

// 祝福语池：每次进入随机取一句（保持「{名字}，愿你…」的格式，不连续重复）
const BLESSINGS = [
  '{name}，愿你岁岁平安，常有欢喜',
  '{name}，愿你所念皆如愿，所行皆坦途',
  '{name}，愿你眼里常有星光，心里常驻温柔',
  '{name}，愿冬有暖阳，岁岁无忧，喜乐长安',
  '{name}，愿你三冬暖，愿你春不寒，愿你天黑有灯',
  '{name}，愿所有美好都如期而至，奔向你的都是好消息',
  '{name}，愿星光不问赶路人，岁月不负有心人',
  '{name}，愿你的每个明天，都比今天更值得期待',
];

let lastBlessing = -1;

export function pickBlessing(name) {
  const safeName = name || '朋友';
  let i = Math.floor(Math.random() * BLESSINGS.length);
  if (i === lastBlessing) i = (i + 1 + Math.floor(Math.random() * (BLESSINGS.length - 1))) % BLESSINGS.length;
  lastBlessing = i;
  return BLESSINGS[i].replace('{name}', safeName);
}

// 引导语池：圣诞树长成、祝福词输出后，邀请用户再次点击圣诞树
const GUIDE_LINES = [
  '轻轻点一下圣诞树，星光会落回雪地，再为你重新长成',
  '再点一下这棵树吧，让它为你再下一场雪、再亮一次',
  '想再看一次的话，轻触圣诞树，星光会重新落回雪地、再长成一片圣诞夜',
  '轻点圣诞树，让这场雪为你重来一次',
];

let lastGuide = -1;

export function pickGuide() {
  let i = Math.floor(Math.random() * GUIDE_LINES.length);
  if (i === lastGuide) i = (i + 1) % GUIDE_LINES.length;
  lastGuide = i;
  return GUIDE_LINES[i];
}

// 婉婷专属表白情话：真诚克制、不落俗套（每次随机取一组，不连续重复）
const CONFESSIONS = [
  ['婉婷，', '我不太会说漂亮话，', '只是每次抬头看见星星，', '都会想起你的名字。'],
  ['婉婷，', '这棵树上的每一粒光，', '都是我攒了很久的喜欢，', '今晚全部为你亮起来。'],
  ['婉婷，', '世界很大，风雪很吵，', '可只要你在身边，', '我就觉得四季都很温柔。'],
  ['婉婷，', '我把心愿写进雪里，', '它没有声音，', '却句句都是你的名字。'],
  ['婉婷，', '谢谢你出现在我的冬天，', '让平凡的日子，', '也有了值得期待的光。'],
  ['婉婷，', '喜欢不是一时兴起，', '是想了很久之后，', '依然觉得是你。'],
  ['婉婷，', '愿今后的每一场雪，', '都有人陪你一起看——', '如果可以，我希望那个人是我。'],
  ['婉婷，', '你不用变得很耀眼，', '你只要做你自己，', '就已经是我眼里的光。'],
  ['婉婷，', '树会重新长出来，', '雪会再落一次，', '而喜欢你，是一直的事。'],
  ['婉婷，', '这一生很短，', '我想把每一个平安夜，', '都留给你。'],
];

let lastConfession = -1;

export function pickConfession() {
  let i = Math.floor(Math.random() * CONFESSIONS.length);
  if (i === lastConfession) i = (i + 1 + Math.floor(Math.random() * (CONFESSIONS.length - 1))) % CONFESSIONS.length;
  lastConfession = i;
  return CONFESSIONS[i];
}
