/* Wandering Panda core: built-in decks, Leitner mastery, Weak Words,
   deck/progress merge, and injectable clock. Loaded by index.html and
   imported by Node tests so the rules stay in one place. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.WanderingPanda = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const STORAGE_PROGRESS = "wp_progress_v1";
  const STORAGE_DECK = "wp_deck_cache_v1";
  const STORAGE_AUTH = "wp_auth_token_v1";
  const API_BASE = "https://read.sneezypenguin.com";
  const MASTER_DAYS = 3;
  /* Stay at or below 200 items per progress POST. The Capy route caps at 200;
     the Wandering Panda route has no smaller published cap. */
  const SYNC_CHUNK = 200;
  const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
  const CITY_IDS = ["beijing", "shanghai", "chengdu", "xian", "rail-family"];

  const CITIES = [
    {
      id: "beijing",
      hanzi: "北京",
      pinyin: "Běijīng",
      english: "Beijing",
      theme: "Airport, Immigration & Hotel",
      shape: "circle",
      icon: "🛂",
      map: { x: 312, y: 86 },
    },
    {
      id: "shanghai",
      hanzi: "上海",
      pinyin: "Shànghǎi",
      english: "Shanghai",
      theme: "Didi, Metro & WeChat/Alipay",
      shape: "square",
      icon: "🚇",
      map: { x: 378, y: 168 },
    },
    {
      id: "chengdu",
      hanzi: "成都",
      pinyin: "Chéngdū",
      english: "Chengdu",
      theme: "Ordering Food & Restaurant Menus",
      shape: "diamond",
      icon: "🍜",
      map: { x: 158, y: 196 },
    },
    {
      id: "xian",
      hanzi: "西安",
      pinyin: "Xī'ān",
      english: "Xi'an",
      theme: "Shopping, Bargaining & Directions",
      shape: "triangle",
      icon: "🧭",
      map: { x: 236, y: 142 },
    },
    {
      id: "rail-family",
      hanzi: "高铁与亲友",
      pinyin: "gāotiě yǔ qīnyǒu",
      english: "High-Speed Rail & Family",
      theme: "Train Stations, Tickets & Chatting with Relatives",
      shape: "hex",
      icon: "🚄",
      map: { x: 292, y: 214 },
    },
  ];

  function W(city, hanzi, pinyin, english, breakdown) {
    return { city: city, hanzi: hanzi, pinyin: pinyin, english: english, breakdown: breakdown };
  }

  const BUILTIN_WORDS = [
    W("beijing", "护照", "hùzhào", "passport", "护 protect + 照 shine / photo document"),
    W("beijing", "入境", "rùjìng", "enter the country; immigration", "入 enter + 境 border / territory"),
    W("beijing", "海关", "hǎiguān", "customs", "海 sea + 关 pass / gate"),
    W("beijing", "行李", "xíngli", "luggage; bags", "行 travel + 李 plum (here: belongings)"),
    W("beijing", "登机牌", "dēngjīpái", "boarding pass", "登 board + 机 plane + 牌 card"),
    W("beijing", "航班", "hángbān", "flight (number)", "航 navigate + 班 scheduled run"),
    W("beijing", "酒店", "jiǔdiàn", "hotel", "酒 wine + 店 shop"),
    W("beijing", "入住", "rùzhù", "check in (hotel)", "入 enter + 住 stay"),
    W("beijing", "押金", "yājīn", "deposit", "押 hold / pledge + 金 money"),
    W("beijing", "前台", "qiántái", "front desk", "前 front + 台 counter"),
    W("beijing", "签证", "qiānzhèng", "visa", "签 sign + 证 certificate"),
    W("beijing", "到达", "dàodá", "arrive", "到 reach + 达 attain"),

    W("shanghai", "地铁", "dìtiě", "metro; subway", "地 ground + 铁 iron / rail"),
    W("shanghai", "扫码", "sǎomǎ", "scan a QR code", "扫 sweep / scan + 码 code"),
    W("shanghai", "支付宝", "Zhīfùbǎo", "Alipay", "支付 pay + 宝 treasure"),
    W("shanghai", "微信支付", "Wēixìn zhīfù", "WeChat Pay", "微信 WeChat + 支付 pay"),
    W("shanghai", "打车", "dǎchē", "hail a ride; take a taxi", "打 do / take + 车 vehicle"),
    W("shanghai", "尾号", "wěihào", "last digits (of a phone number)", "尾 tail / end + 号 number"),
    W("shanghai", "下车", "xiàchē", "get off (a vehicle)", "下 down + 车 vehicle"),
    W("shanghai", "换乘", "huànchéng", "transfer (lines)", "换 change + 乘 ride"),
    W("shanghai", "出口", "chūkǒu", "exit", "出 go out + 口 opening"),
    W("shanghai", "到站", "dàozhàn", "arrive at the stop", "到 reach + 站 station"),
    W("shanghai", "余额", "yú'é", "account balance", "余 leftover + 额 amount"),
    W("shanghai", "师傅", "shīfu", "driver; skilled worker (polite)", "师 teacher / master + 傅 tutor"),

    W("chengdu", "菜单", "càidān", "menu", "菜 dishes + 单 list"),
    W("chengdu", "点餐", "diǎncān", "order food", "点 tap / order + 餐 meal"),
    W("chengdu", "微辣", "wēilà", "mildly spicy", "微 slight + 辣 spicy"),
    W("chengdu", "中辣", "zhōnglà", "medium spicy", "中 medium + 辣 spicy"),
    W("chengdu", "特辣", "tèlà", "extra spicy", "特 special / extra + 辣 spicy"),
    W("chengdu", "不要香菜", "bù yào xiāngcài", "no cilantro", "不要 don't want + 香菜 cilantro"),
    W("chengdu", "米饭", "mǐfàn", "cooked rice", "米 uncooked rice + 饭 meal / rice"),
    W("chengdu", "服务员", "fúwùyuán", "server; waiter", "服务 service + 员 person"),
    W("chengdu", "买单", "mǎidān", "pay the bill", "买 buy + 单 bill"),
    W("chengdu", "打包", "dǎbāo", "pack leftovers; takeaway", "打 do + 包 wrap"),
    W("chengdu", "筷子", "kuàizi", "chopsticks", "筷 chopsticks + 子 noun suffix"),
    W("chengdu", "推荐", "tuījiàn", "recommend", "推 push + 荐 recommend"),

    W("xian", "多少钱", "duōshao qián", "how much money?", "多少 how many + 钱 money"),
    W("xian", "便宜一点", "piányi yīdiǎn", "a little cheaper", "便宜 inexpensive + 一点 a bit"),
    W("xian", "太贵了", "tài guì le", "too expensive", "太 too + 贵 expensive + 了"),
    W("xian", "打折", "dǎzhé", "give a discount", "打 do + 折 fold / discount"),
    W("xian", "可以砍价吗", "kěyǐ kǎnjià ma", "can we bargain?", "可以 can + 砍价 bargain + 吗"),
    W("xian", "左边", "zuǒbian", "left side", "左 left + 边 side"),
    W("xian", "右边", "yòubian", "right side", "右 right + 边 side"),
    W("xian", "一直走", "yīzhí zǒu", "keep going straight", "一直 continuously + 走 walk"),
    W("xian", "路口", "lùkǒu", "intersection", "路 road + 口 opening"),
    W("xian", "附近", "fùjìn", "nearby", "附 attach + 近 near"),
    W("xian", "现金", "xiànjīn", "cash", "现 current + 金 money"),
    W("xian", "怎么走", "zěnme zǒu", "how do I get there?", "怎么 how + 走 go"),

    W("rail-family", "高铁", "gāotiě", "high-speed rail", "高 high + 铁 iron / rail"),
    W("rail-family", "火车站", "huǒchēzhàn", "railway station", "火车 train + 站 station"),
    W("rail-family", "车票", "chēpiào", "train ticket", "车 vehicle + 票 ticket"),
    W("rail-family", "检票口", "jiǎnpiàokǒu", "ticket gate", "检票 check tickets + 口 gate"),
    W("rail-family", "候车室", "hòuchēshì", "waiting room", "候 wait + 车 train + 室 room"),
    W("rail-family", "身份证", "shēnfènzhèng", "national ID card", "身份 identity + 证 certificate"),
    W("rail-family", "座位", "zuòwèi", "seat", "座 seat + 位 place"),
    W("rail-family", "晚点", "wǎndiǎn", "delayed; late", "晚 late + 点 time point"),
    W("rail-family", "接站", "jiēzhàn", "pick someone up at the station", "接 meet / receive + 站 station"),
    W("rail-family", "时差", "shíchā", "jet lag; time difference", "时 time + 差 difference"),
    W("rail-family", "好久不见", "hǎojiǔ bùjiàn", "long time no see", "好久 a long time + 不见 haven't seen"),
    W("rail-family", "一路平安", "yīlù píng'ān", "have a safe trip", "一路 the whole way + 平安 peace"),
  ];

  function tok(hanzi, pinyin, english, breakdown) {
    const t = { hanzi: hanzi, pinyin: pinyin || "", english: english || "" };
    if (breakdown) t.breakdown = breakdown;
    if (!pinyin && !english) t.punct = true;
    return t;
  }

  const PUNCT_RE = /[，。？！：、；,.?!]/;

  function explodeToken(t) {
    if (!t || t.punct) return [t];
    const s = String(t.hanzi || "");
    if (!PUNCT_RE.test(s)) return [t];
    const out = [];
    let buf = "";
    for (let i = 0; i < s.length; i++) {
      const ch = s.charAt(i);
      if (PUNCT_RE.test(ch)) {
        if (buf) {
          const piece = { hanzi: buf, pinyin: t.pinyin || "", english: t.english || "" };
          if (t.breakdown) piece.breakdown = t.breakdown;
          out.push(piece);
          buf = "";
        }
        out.push(tok(ch, "", ""));
      } else {
        buf += ch;
      }
    }
    if (buf) {
      const piece = { hanzi: buf, pinyin: t.pinyin || "", english: t.english || "" };
      if (t.breakdown) piece.breakdown = t.breakdown;
      out.push(piece);
    }
    return out.length ? out : [t];
  }

  const READ_SNIPPETS = [
    {
      id: "bj-imm",
      city: "beijing",
      title: "入境柜台",
      titleEn: "Immigration counter",
      lines: [
        [tok("请出示", "qǐng chūshì", "please show"), tok("护照", "hùzhào", "passport", "护 protect + 照 document"), tok("。", "", "")],
        [tok("来中国", "lái Zhōngguó", "coming to China"), tok("做什么", "zuò shénme", "to do what"), tok("？", "", "")],
        [tok("旅游", "lǚyóu", "tourism"), tok("。住", "zhù", "stay"), tok("酒店", "jiǔdiàn", "hotel"), tok("。", "", "")],
        [tok("请看镜头", "qǐng kàn jìngtóu", "please look at the camera"), tok("。", "", "")],
      ],
    },
    {
      id: "bj-hotel",
      city: "beijing",
      title: "酒店入住",
      titleEn: "Hotel check-in",
      lines: [
        [tok("您好", "nín hǎo", "hello"), tok("，欢迎入住", "huānyíng rùzhù", "welcome, check in"), tok("。", "", "")],
        [tok("请把", "qǐng bǎ", "please take"), tok("护照", "hùzhào", "passport"), tok("给我", "gěi wǒ", "give me"), tok("。", "", "")],
        [tok("需要刷卡付", "xūyào shuākǎ fù", "need to pay by card"), tok("押金", "yājīn", "deposit", "押 pledge + 金 money"), tok("。", "", "")],
        [tok("早餐在二楼", "zǎocān zài èr lóu", "breakfast is on the 2nd floor"), tok("，七点开始", "qī diǎn kāishǐ", "starts at 7"), tok("。", "", "")],
        [tok("电梯在", "diàntī zài", "the elevator is"), tok("前台", "qiántái", "front desk"), tok("左边", "zuǒbian", "to the left"), tok("。", "", "")],
      ],
    },
    {
      id: "bj-bag",
      city: "beijing",
      title: "行李提取",
      titleEn: "Baggage claim sign",
      lines: [
        [tok("国际到达", "guójì dàodá", "international arrivals"), tok("。", "", "")],
        [tok("航班", "hángbān", "flight"), tok("行李", "xíngli", "luggage"), tok("在三号转盘", "zài sān hào zhuànpán", "is on carousel 3"), tok("。", "", "")],
        [tok("海关", "hǎiguān", "customs"), tok("申报请走红色通道", "shēnbào qǐng zǒu hóngsè tōngdào", "declare and use the red channel"), tok("。", "", "")],
        [tok("无需申报请走绿色通道", "wúxū shēnbào qǐng zǒu lǜsè tōngdào", "nothing to declare: green channel"), tok("。", "", "")],
      ],
    },
    {
      id: "sh-didi",
      city: "shanghai",
      title: "司机消息",
      titleEn: "Didi driver message",
      lines: [
        [tok("您好", "nín hǎo", "hello"), tok("，我是您的司机", "wǒ shì nín de sījī", "I am your driver"), tok("。", "", "")],
        [tok("我在", "wǒ zài", "I am at"), tok("到达层", "dàodá céng", "arrivals level"), tok("B2出口", "B2 chūkǒu", "exit B2"), tok("。", "", "")],
        [tok("请告诉我", "qǐng gàosu wǒ", "please tell me"), tok("手机尾号", "shǒujī wěihào", "last digits of the phone"), tok("。", "", "")],
        [tok("上车后请系好安全带", "shàngchē hòu qǐng jì hǎo ānquándài", "after boarding, fasten the seat belt"), tok("。", "", "")],
      ],
    },
    {
      id: "sh-metro",
      city: "shanghai",
      title: "地铁提示",
      titleEn: "Metro notice",
      lines: [
        [tok("本次列车开往", "běn cì lièchē kāi wǎng", "this train is bound for"), tok("人民广场", "Rénmín Guǎngchǎng", "People's Square"), tok("。", "", "")],
        [tok("下一站", "xià yī zhàn", "next stop"), tok("静安寺", "Jìng'ān Sì", "Jing'an Temple"), tok("。", "", "")],
        [tok("换乘二号线请走右侧通道", "huànchéng èr hào xiàn qǐng zǒu yòu cè tōngdào", "transfer to Line 2 via the right passage"), tok("。", "", "")],
        [tok("下车请拿好行李", "xiàchē qǐng ná hǎo xíngli", "take your bags when you get off"), tok("。", "", "")],
      ],
    },
    {
      id: "sh-pay",
      city: "shanghai",
      title: "付款页面",
      titleEn: "Payment screen",
      lines: [
        [tok("请使用", "qǐng shǐyòng", "please use"), tok("支付宝", "Zhīfùbǎo", "Alipay"), tok("或", "huò", "or"), tok("微信支付", "Wēixìn zhīfù", "WeChat Pay"), tok("。", "", "")],
        [tok("请扫码付款", "qǐng sǎomǎ fùkuǎn", "please scan to pay"), tok("。", "", "")],
        [tok("余额不足", "yú'é bùzú", "insufficient balance"), tok("，请更换支付方式", "qǐng gēnghuàn zhīfù fāngshì", "please change payment method"), tok("。", "", "")],
        [tok("支付成功", "zhīfù chénggōng", "payment successful"), tok("。", "", "")],
      ],
    },
    {
      id: "cd-menu",
      city: "chengdu",
      title: "菜单片段",
      titleEn: "Menu excerpt",
      lines: [
        [tok("本店推荐", "běn diàn tuījiàn", "house recommendations"), tok("：", "", "")],
        [tok("麻婆豆腐", "mápó dòufu", "mapo tofu"), tok("  中辣", "zhōnglà", "medium spicy"), tok("。", "", "")],
        [tok("回锅肉", "huíguōròu", "twice-cooked pork"), tok("  微辣", "wēilà", "mildly spicy"), tok("。", "", "")],
        [tok("米饭", "mǐfàn", "rice"), tok("两元一碗", "liǎng yuán yī wǎn", "2 yuan a bowl"), tok("。", "", "")],
        [tok("可备注", "kě bèizhù", "you may note"), tok("不要香菜", "bù yào xiāngcài", "no cilantro"), tok("。", "", "")],
      ],
    },
    {
      id: "cd-order",
      city: "chengdu",
      title: "点餐对话",
      titleEn: "Ordering at the table",
      lines: [
        [tok("服务员", "fúwùyuán", "server"), tok("：几位？要点什么？", "jǐ wèi? yào diǎn shénme?", "how many people? what would you like?")],
        [tok("客人", "kèrén", "guest"), tok("：两位。先看一下", "liǎng wèi. xiān kàn yīxià", "two people. we'll look first"), tok("菜单", "càidān", "menu"), tok("。", "", "")],
        [tok("服务员", "fúwùyuán", "server"), tok("：辣度要微辣、中辣还是特辣？", "làdù yào wēilà, zhōnglà háishi tèlà?", "mild, medium, or extra spicy?")],
        [tok("客人", "kèrén", "guest"), tok("：微辣。再来两碗米饭。", "wēilà. zài lái liǎng wǎn mǐfàn.", "mild. two more bowls of rice.")],
        [tok("服务员", "fúwùyuán", "server"), tok("：好的，请稍等。", "hǎo de, qǐng shāo děng.", "OK, please wait a moment.")],
      ],
    },
    {
      id: "cd-bill",
      city: "chengdu",
      title: "结账",
      titleEn: "Paying the bill",
      lines: [
        [tok("客人", "kèrén", "guest"), tok("：服务员，买单。", "fúwùyuán, mǎidān.", "server, the bill please.")],
        [tok("服务员", "fúwùyuán", "server"), tok("：一共八十六。可以扫码。", "yīgòng bāshíliù. kěyǐ sǎomǎ.", "86 total. you can scan.")],
        [tok("客人", "kèrén", "guest"), tok("：剩下的菜请打包。", "shèngxià de cài qǐng dǎbāo.", "please pack the leftover dishes.")],
        [tok("服务员", "fúwùyuán", "server"), tok("：好，筷子在桌上。", "hǎo, kuàizi zài zhuō shàng.", "OK, chopsticks are on the table.")],
      ],
    },
    {
      id: "xa-shop",
      city: "xian",
      title: "买纪念品",
      titleEn: "Buying a souvenir",
      lines: [
        [tok("客人", "kèrén", "guest"), tok("：这个多少钱？", "zhège duōshao qián?", "how much is this?")],
        [tok("摊主", "tānzhǔ", "stall owner"), tok("：一百二。", "yībǎi èr.", "120.")],
        [tok("客人", "kèrén", "guest"), tok("：太贵了，可以便宜一点吗？", "tài guì le, kěyǐ piányi yīdiǎn ma?", "too expensive, a bit cheaper?")],
        [tok("摊主", "tānzhǔ", "stall owner"), tok("：今天可以打折，九十拿走。", "jīntiān kěyǐ dǎzhé, jiǔshí názǒu.", "discount today, take it for 90.")],
        [tok("客人", "kèrén", "guest"), tok("：我没有现金，可以扫码吗？", "wǒ méiyǒu xiànjīn, kěyǐ sǎomǎ ma?", "I have no cash, can I scan?")],
      ],
    },
    {
      id: "xa-dir",
      city: "xian",
      title: "问路",
      titleEn: "Asking directions",
      lines: [
        [tok("请问", "qǐngwèn", "excuse me"), tok("钟楼怎么走？", "Zhōnglóu zěnme zǒu?", "how do I get to the Bell Tower?")],
        [tok("一直走", "yīzhí zǒu", "go straight"), tok("，到前面路口。", "dào qiánmiàn lùkǒu.", "to the intersection ahead.")],
        [tok("过了路口往左边走。", "guò le lùkǒu wǎng zuǒbian zǒu.", "after the intersection, go left.")],
        [tok("地铁站就在附近。", "dìtiězhàn jiù zài fùjìn.", "the metro station is nearby.")],
      ],
    },
    {
      id: "xa-bargain",
      city: "xian",
      title: "砍价",
      titleEn: "Bargaining",
      lines: [
        [tok("可以砍价吗？", "kěyǐ kǎnjià ma?", "can we bargain?")],
        [tok("最低一百，不能再少了。", "zuìdī yībǎi, bù néng zài shǎo le.", "100 is the lowest.")],
        [tok("我再看看右边那家。", "wǒ zài kànkan yòubian nà jiā.", "I'll look at the shop on the right.")],
        [tok("好吧，九十，现金或扫码都行。", "hǎo ba, jiǔshí, xiànjīn huò sǎomǎ dōu xíng.", "OK, 90, cash or scan.")],
      ],
    },
    {
      id: "rf-board",
      city: "rail-family",
      title: "车站大屏",
      titleEn: "Station board",
      lines: [
        [tok("G1234次", "G yāo èr sān sì cì", "train G1234"), tok("开往上海虹桥", "kāi wǎng Shànghǎi Hóngqiáo", "to Shanghai Hongqiao"), tok("。", "", "")],
        [tok("检票口", "jiǎnpiàokǒu", "ticket gate"), tok("B12，正在检票。", "B12, zhèngzài jiǎnpiào.", "B12, now boarding.")],
        [tok("请携带身份证和车票。", "qǐng xiédài shēnfènzhèng hé chēpiào.", "please bring ID and ticket.")],
        [tok("晚点十五分钟。", "wǎndiǎn shíwǔ fēnzhōng.", "delayed 15 minutes.")],
      ],
    },
    {
      id: "rf-family",
      city: "rail-family",
      title: "亲戚接站",
      titleEn: "Relatives at the station",
      lines: [
        [tok("好久不见！路上顺利吗？", "hǎojiǔ bùjiàn! lùshàng shùnlì ma?", "long time no see! was the trip smooth?")],
        [tok("还好，就是有点时差。", "hái hǎo, jiùshì yǒudiǎn shíchā.", "fine, just a bit of jet lag.")],
        [tok("我们在出站口接站。", "wǒmen zài chūzhànkǒu jiēzhàn.", "we're picking you up at the exit.")],
        [tok("晚饭已经准备好了。", "wǎnfàn yǐjīng zhǔnbèi hǎo le.", "dinner is already ready.")],
        [tok("一路平安就好。", "yīlù píng'ān jiù hǎo.", "glad you arrived safely.")],
      ],
    },
    {
      id: "rf-seat",
      city: "rail-family",
      title: "找座位",
      titleEn: "Finding a seat",
      lines: [
        [tok("请问这是八车十二A吗？", "qǐngwèn zhè shì bā chē shí'èr A ma?", "is this car 8, seat 12A?")],
        [tok("对，靠窗座位。", "duì, kào chuāng zuòwèi.", "yes, the window seat.")],
        [tok("行李放在上方架子上。", "xíngli fàng zài shàngfāng jiàzi shàng.", "put bags on the overhead rack.")],
        [tok("列车马上开车。", "lièchē mǎshàng kāichē.", "the train is about to leave.")],
      ],
    },
  ];

  const LISTEN_CLIPS = [
    {
      id: "bj-l1",
      city: "beijing",
      situation: "Immigration window",
      spoken: "请出示护照。来中国做什么？",
      keyHanzi: "护照",
      question: "What is the officer asking you to show?",
      choices: [
        { text: "Your passport", correct: true },
        { text: "Your hotel key", correct: false },
        { text: "A metro card", correct: false },
      ],
      transcript: {
        hanzi: "请出示护照。来中国做什么？",
        pinyin: "Qǐng chūshì hùzhào. Lái Zhōngguó zuò shénme?",
        english: "Please show your passport. What are you coming to China to do?",
        breakdown: "出示 show + 护照 passport",
      },
    },
    {
      id: "bj-l2",
      city: "beijing",
      situation: "Hotel front desk",
      spoken: "入住需要押金，请刷卡。早餐在二楼。",
      keyHanzi: "押金",
      question: "What does the hotel need at check-in?",
      choices: [
        { text: "A deposit paid by card", correct: true },
        { text: "A printed visa photo", correct: false },
        { text: "Cash only for breakfast", correct: false },
      ],
      transcript: {
        hanzi: "入住需要押金，请刷卡。早餐在二楼。",
        pinyin: "Rùzhù xūyào yājīn, qǐng shuākǎ. Zǎocān zài èr lóu.",
        english: "Check-in needs a deposit; please pay by card. Breakfast is on the second floor.",
        breakdown: "押金 deposit + 刷卡 swipe a card",
      },
    },
    {
      id: "bj-l3",
      city: "beijing",
      situation: "Baggage claim",
      spoken: "国际到达的行李在三号转盘。",
      keyHanzi: "行李",
      question: "Where should you collect the bags?",
      selfCheck: true,
      transcript: {
        hanzi: "国际到达的行李在三号转盘。",
        pinyin: "Guójì dàodá de xíngli zài sān hào zhuànpán.",
        english: "Bags from international arrivals are on carousel 3.",
        breakdown: "行李 luggage + 转盘 carousel",
      },
    },
    {
      id: "bj-l4",
      city: "beijing",
      situation: "Customs channel",
      spoken: "无需申报请走绿色通道。",
      keyHanzi: "海关",
      question: "If you have nothing to declare, which channel do you take?",
      choices: [
        { text: "The green channel", correct: true },
        { text: "The red channel", correct: false },
        { text: "Back to immigration", correct: false },
      ],
      transcript: {
        hanzi: "无需申报请走绿色通道。",
        pinyin: "Wúxū shēnbào qǐng zǒu lǜsè tōngdào.",
        english: "If you have nothing to declare, please take the green channel.",
        breakdown: "无需申报 nothing to declare + 通道 channel",
      },
    },
    {
      id: "sh-l1",
      city: "shanghai",
      situation: "Didi driver",
      spoken: "您好，请问手机尾号是多少？",
      keyHanzi: "尾号",
      question: "What is the driver asking for?",
      choices: [
        { text: "The last digits of your phone number", correct: true },
        { text: "Your hotel room number", correct: false },
        { text: "The metro line number", correct: false },
      ],
      transcript: {
        hanzi: "您好，请问手机尾号是多少？",
        pinyin: "Nín hǎo, qǐngwèn shǒujī wěihào shì duōshao?",
        english: "Hello, what are the last digits of your phone number?",
        breakdown: "手机 phone + 尾号 last digits",
      },
    },
    {
      id: "sh-l2",
      city: "shanghai",
      situation: "Metro announcement",
      spoken: "下一站人民广场。换乘二号线的乘客请准备。",
      keyHanzi: "换乘",
      question: "What should transferring riders get ready for?",
      choices: [
        { text: "Changing to Line 2 at People's Square", correct: true },
        { text: "Leaving the station for a taxi", correct: false },
        { text: "Buying a new ticket on board", correct: false },
      ],
      transcript: {
        hanzi: "下一站人民广场。换乘二号线的乘客请准备。",
        pinyin: "Xià yī zhàn Rénmín Guǎngchǎng. Huànchéng èr hào xiàn de chéngkè qǐng zhǔnbèi.",
        english: "Next stop is People's Square. Passengers transferring to Line 2, please get ready.",
        breakdown: "换乘 transfer + 乘客 passengers",
      },
    },
    {
      id: "sh-l3",
      city: "shanghai",
      situation: "Payment prompt",
      spoken: "余额不足，请更换支付方式或使用微信支付。",
      keyHanzi: "余额",
      question: "Why did the payment fail?",
      selfCheck: true,
      transcript: {
        hanzi: "余额不足，请更换支付方式或使用微信支付。",
        pinyin: "Yú'é bùzú, qǐng gēnghuàn zhīfù fāngshì huò shǐyòng Wēixìn zhīfù.",
        english: "Insufficient balance. Please change the payment method or use WeChat Pay.",
        breakdown: "余额 balance + 不足 not enough",
      },
    },
    {
      id: "sh-l4",
      city: "shanghai",
      situation: "Pickup point",
      spoken: "我在到达层B2出口，黑色轿车。",
      keyHanzi: "出口",
      question: "Where is the driver waiting?",
      choices: [
        { text: "Arrivals level, exit B2", correct: true },
        { text: "Departures hall, gate 12", correct: false },
        { text: "Inside the metro car", correct: false },
      ],
      transcript: {
        hanzi: "我在到达层B2出口，黑色轿车。",
        pinyin: "Wǒ zài dàodá céng B2 chūkǒu, hēisè jiàochē.",
        english: "I'm at arrivals level, exit B2, in a black sedan.",
        breakdown: "到达层 arrivals level + 出口 exit",
      },
    },
    {
      id: "cd-l1",
      city: "chengdu",
      situation: "Waiter asking spice",
      spoken: "请问辣度要微辣、中辣还是特辣？",
      keyHanzi: "微辣",
      question: "What is the waiter asking?",
      choices: [
        { text: "How spicy you want the dish", correct: true },
        { text: "Whether you want ice in a drink", correct: false },
        { text: "If you need a taxi", correct: false },
      ],
      transcript: {
        hanzi: "请问辣度要微辣、中辣还是特辣？",
        pinyin: "Qǐngwèn làdù yào wēilà, zhōnglà háishi tèlà?",
        english: "Would you like mild, medium, or extra spicy?",
        breakdown: "辣度 spice level + 微辣 mildly spicy",
      },
    },
    {
      id: "cd-l2",
      city: "chengdu",
      situation: "Drink order",
      spoken: "这杯酸梅汤要冰的还是常温？",
      keyHanzi: "推荐",
      question: "What choice is being offered for the drink?",
      selfCheck: true,
      transcript: {
        hanzi: "这杯酸梅汤要冰的还是常温？",
        pinyin: "Zhè bēi suānméitāng yào bīng de háishi chángwēn?",
        english: "Do you want this sour-plum drink iced or room temperature?",
        breakdown: "冰 ice + 常温 room temperature",
      },
    },
    {
      id: "cd-l3",
      city: "chengdu",
      situation: "Paying and packing",
      spoken: "一共八十六。剩下的菜要打包吗？",
      keyHanzi: "打包",
      question: "What is the server asking after stating the total?",
      choices: [
        { text: "Whether to pack the leftovers", correct: true },
        { text: "Whether you want extra chili oil", correct: false },
        { text: "Whether you need chopsticks to go", correct: false },
      ],
      transcript: {
        hanzi: "一共八十六。剩下的菜要打包吗？",
        pinyin: "Yīgòng bāshíliù. Shèngxià de cài yào dǎbāo ma?",
        english: "That's 86 altogether. Do you want the leftover dishes packed?",
        breakdown: "一共 altogether + 打包 pack up",
      },
    },
    {
      id: "cd-l4",
      city: "chengdu",
      situation: "Menu suggestion",
      spoken: "本店推荐麻婆豆腐，可以备注不要香菜。",
      keyHanzi: "不要香菜",
      question: "What can you write as a note on the order?",
      choices: [
        { text: "No cilantro", correct: true },
        { text: "No rice", correct: false },
        { text: "Extra ice", correct: false },
      ],
      transcript: {
        hanzi: "本店推荐麻婆豆腐，可以备注不要香菜。",
        pinyin: "Běn diàn tuījiàn mápó dòufu, kěyǐ bèizhù bù yào xiāngcài.",
        english: "The house recommends mapo tofu. You can note: no cilantro.",
        breakdown: "推荐 recommend + 不要香菜 no cilantro",
      },
    },
    {
      id: "xa-l1",
      city: "xian",
      situation: "Stall price",
      spoken: "这个一百二，今天可以打折。",
      keyHanzi: "打折",
      question: "What is the seller offering?",
      choices: [
        { text: "A discount on the 120 price", correct: true },
        { text: "A free metro ticket", correct: false },
        { text: "Cash only, no bargaining", correct: false },
      ],
      transcript: {
        hanzi: "这个一百二，今天可以打折。",
        pinyin: "Zhège yībǎi èr, jīntiān kěyǐ dǎzhé.",
        english: "This one is 120. We can give a discount today.",
        breakdown: "一百二 120 + 打折 discount",
      },
    },
    {
      id: "xa-l2",
      city: "xian",
      situation: "Directions",
      spoken: "一直走到路口，然后往左边走。地铁站就在附近。",
      keyHanzi: "一直走",
      question: "After the intersection, which way do you go?",
      choices: [
        { text: "Turn left", correct: true },
        { text: "Turn right", correct: false },
        { text: "Go back the way you came", correct: false },
      ],
      transcript: {
        hanzi: "一直走到路口，然后往左边走。地铁站就在附近。",
        pinyin: "Yīzhí zǒu dào lùkǒu, ránhòu wǎng zuǒbian zǒu. Dìtiězhàn jiù zài fùjìn.",
        english: "Go straight to the intersection, then turn left. The metro station is nearby.",
        breakdown: "路口 intersection + 左边 left side",
      },
    },
    {
      id: "xa-l3",
      city: "xian",
      situation: "Bargaining",
      spoken: "太贵了。可以便宜一点吗？我没有现金。",
      keyHanzi: "太贵了",
      question: "What is the shopper saying?",
      selfCheck: true,
      transcript: {
        hanzi: "太贵了。可以便宜一点吗？我没有现金。",
        pinyin: "Tài guì le. Kěyǐ piányi yīdiǎn ma? Wǒ méiyǒu xiànjīn.",
        english: "That's too expensive. Can it be a bit cheaper? I don't have cash.",
        breakdown: "太贵了 too expensive + 现金 cash",
      },
    },
    {
      id: "xa-l4",
      city: "xian",
      situation: "Asking the way",
      spoken: "请问钟楼怎么走？要坐地铁吗？",
      keyHanzi: "怎么走",
      question: "What does the speaker want to know?",
      choices: [
        { text: "How to get to the Bell Tower", correct: true },
        { text: "How much a souvenir costs", correct: false },
        { text: "Where to buy a train ticket", correct: false },
      ],
      transcript: {
        hanzi: "请问钟楼怎么走？要坐地铁吗？",
        pinyin: "Qǐngwèn Zhōnglóu zěnme zǒu? Yào zuò dìtiě ma?",
        english: "Excuse me, how do I get to the Bell Tower? Do I need the metro?",
        breakdown: "怎么走 how to go + 钟楼 Bell Tower",
      },
    },
    {
      id: "rf-l1",
      city: "rail-family",
      situation: "Boarding announcement",
      spoken: "G1234次列车开始检票，请前往B12检票口。",
      keyHanzi: "检票口",
      question: "Where should passengers go now?",
      choices: [
        { text: "Ticket gate B12", correct: true },
        { text: "The hotel front desk", correct: false },
        { text: "Baggage carousel 3", correct: false },
      ],
      transcript: {
        hanzi: "G1234次列车开始检票，请前往B12检票口。",
        pinyin: "G yāo èr sān sì cì lièchē kāishǐ jiǎnpiào, qǐng qiánwǎng B12 jiǎnpiàokǒu.",
        english: "Train G1234 is now checking tickets. Please go to gate B12.",
        breakdown: "检票 check tickets + 检票口 ticket gate",
      },
    },
    {
      id: "rf-l2",
      city: "rail-family",
      situation: "Delay notice",
      spoken: "本次列车晚点十五分钟，请在候车室等候。",
      keyHanzi: "晚点",
      question: "What should passengers do?",
      choices: [
        { text: "Wait in the waiting room; the train is 15 minutes late", correct: true },
        { text: "Board immediately at any gate", correct: false },
        { text: "Collect a refund at customs", correct: false },
      ],
      transcript: {
        hanzi: "本次列车晚点十五分钟，请在候车室等候。",
        pinyin: "Běn cì lièchē wǎndiǎn shíwǔ fēnzhōng, qǐng zài hòuchēshì děnghòu.",
        english: "This train is 15 minutes late. Please wait in the waiting room.",
        breakdown: "晚点 delayed + 候车室 waiting room",
      },
    },
    {
      id: "rf-l3",
      city: "rail-family",
      situation: "Relative on the phone",
      spoken: "飞机还好吗？有没有时差？我们去接站。",
      keyHanzi: "时差",
      question: "What is the relative asking about?",
      selfCheck: true,
      transcript: {
        hanzi: "飞机还好吗？有没有时差？我们去接站。",
        pinyin: "Fēijī hái hǎo ma? Yǒu méiyǒu shíchā? Wǒmen qù jiēzhàn.",
        english: "Was the flight OK? Do you have jet lag? We'll pick you up at the station.",
        breakdown: "时差 jet lag + 接站 pick up at the station",
      },
    },
    {
      id: "rf-l4",
      city: "rail-family",
      situation: "Finding the seat",
      spoken: "请对号入座。八车十二A是靠窗座位。",
      keyHanzi: "座位",
      question: "What kind of seat is 12A in car 8?",
      choices: [
        { text: "A window seat", correct: true },
        { text: "A standing place by the door", correct: false },
        { text: "A seat in the dining car only", correct: false },
      ],
      transcript: {
        hanzi: "请对号入座。八车十二A是靠窗座位。",
        pinyin: "Qǐng duìhào rùzuò. Bā chē shí'èr A shì kào chuāng zuòwèi.",
        english: "Please sit in your assigned seat. Car 8, 12A is a window seat.",
        breakdown: "对号入座 sit by ticket number + 靠窗 by the window",
      },
    },
  ];

  READ_SNIPPETS.forEach(function (sn) {
    sn.lines = sn.lines.map(function (line) {
      const out = [];
      for (let i = 0; i < line.length; i++) {
        const pieces = explodeToken(line[i]);
        for (let j = 0; j < pieces.length; j++) out.push(pieces[j]);
      }
      return out;
    });
  });

  let clockProvider = function () { return new Date(); };

  function setClock(fn) {
    clockProvider = typeof fn === "function" ? fn : function () { return new Date(); };
  }

  function resetClock() {
    clockProvider = function () { return new Date(); };
  }

  function pad2(n) {
    return (n < 10 ? "0" : "") + n;
  }

  function localToday() {
    const v = clockProvider();
    if (typeof v === "string" && DAY_RE.test(v)) return v;
    const d = v instanceof Date ? v : new Date(v);
    if (!(d instanceof Date) || isNaN(d.getTime())) {
      const now = new Date();
      return now.getFullYear() + "-" + pad2(now.getMonth() + 1) + "-" + pad2(now.getDate());
    }
    return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
  }

  function nowIso() {
    const v = clockProvider();
    if (typeof v === "string" && DAY_RE.test(v)) return v + "T12:00:00.000Z";
    const d = v instanceof Date ? v : new Date(v);
    if (d instanceof Date && !isNaN(d.getTime())) return d.toISOString();
    return new Date().toISOString();
  }

  function cityById(id) {
    for (let i = 0; i < CITIES.length; i++) {
      if (CITIES[i].id === id) return CITIES[i];
    }
    return null;
  }

  function builtinDeck() {
    return {
      cities: CITIES.map(function (c) {
        return {
          id: c.id,
          hanzi: c.hanzi,
          pinyin: c.pinyin,
          english: c.english,
          theme: c.theme,
          words: BUILTIN_WORDS.filter(function (w) { return w.city === c.id; }).map(cloneWord),
        };
      }),
      words: BUILTIN_WORDS.map(cloneWord),
      snippets: READ_SNIPPETS,
      clips: LISTEN_CLIPS,
    };
  }

  function cloneWord(w) {
    return {
      city: w.city,
      hanzi: w.hanzi,
      pinyin: w.pinyin,
      english: w.english,
      breakdown: w.breakdown || "",
      priority: typeof w.priority === "number" ? w.priority : 0,
      custom: !!w.custom,
    };
  }

  function emptyItem(hanzi, city) {
    return {
      hanzi: hanzi,
      city: city || "",
      correct_days: [],
      removed_days: [],
      demoted_on: [],
      last_demote_day: "",
      got_it_count: 0,
      shaky_count: 0,
      missed_count: 0,
      read_taps: 0,
      listen_replays: 0,
      last_seen_at: "",
    };
  }

  function emptyProgress() {
    return { version: 1, items: {} };
  }

  function asCount(n) {
    const v = Math.floor(Number(n));
    return isFinite(v) && v > 0 ? v : 0;
  }

  function uniqueDays(list) {
    const out = [];
    if (!Array.isArray(list)) return out;
    for (let i = 0; i < list.length; i++) {
      const d = list[i];
      if (typeof d === "string" && DAY_RE.test(d) && out.indexOf(d) < 0) out.push(d);
    }
    out.sort();
    return out;
  }

  function normalizeItem(raw, hanzi) {
    const src = raw && typeof raw === "object" ? raw : {};
    const item = emptyItem(hanzi || src.hanzi || "", src.city || "");
    item.removed_days = uniqueDays(src.removed_days);
    if (typeof src.removed_day === "string" && DAY_RE.test(src.removed_day) && item.removed_days.indexOf(src.removed_day) < 0) {
      item.removed_days.push(src.removed_day);
      item.removed_days = uniqueDays(item.removed_days);
    }
    item.demoted_on = uniqueDays(src.demoted_on);
    item.last_demote_day = typeof src.last_demote_day === "string" && DAY_RE.test(src.last_demote_day)
      ? src.last_demote_day
      : (item.demoted_on.length ? item.demoted_on[item.demoted_on.length - 1] : "");
    item.correct_days = uniqueDays(src.correct_days).filter(function (day) {
      return item.removed_days.indexOf(day) < 0;
    });
    item.got_it_count = asCount(src.got_it_count);
    item.shaky_count = asCount(src.shaky_count);
    item.missed_count = asCount(src.missed_count);
    item.read_taps = asCount(src.read_taps);
    item.listen_replays = asCount(src.listen_replays);
    item.last_seen_at = typeof src.last_seen_at === "string" ? src.last_seen_at : "";
    if (typeof src.city === "string") item.city = src.city;
    return item;
  }

  function normalizeProgress(raw) {
    const out = emptyProgress();
    if (!raw || typeof raw !== "object") return out;
    const srcItems = raw.items || raw.progress;
    if (Array.isArray(srcItems)) {
      for (let i = 0; i < srcItems.length; i++) {
        const it = srcItems[i];
        if (!it || typeof it.hanzi !== "string" || !it.hanzi) continue;
        out.items[it.hanzi] = normalizeItem(it, it.hanzi);
      }
    } else if (srcItems && typeof srcItems === "object") {
      const keys = Object.keys(srcItems);
      for (let i = 0; i < keys.length; i++) {
        const hanzi = keys[i];
        out.items[hanzi] = normalizeItem(srcItems[hanzi], hanzi);
      }
    }
    return out;
  }

  function getItem(progress, hanzi, city) {
    const p = progress && progress.items ? progress : normalizeProgress(progress);
    if (!p.items[hanzi]) p.items[hanzi] = emptyItem(hanzi, city);
    if (city && !p.items[hanzi].city) p.items[hanzi].city = city;
    return p.items[hanzi];
  }

  function isMastered(item) {
    return uniqueDays(item && item.correct_days).length >= MASTER_DAYS;
  }

  function needsReview(item) {
    if (!item) return false;
    const n = uniqueDays(item.correct_days).length;
    return n < MASTER_DAYS && uniqueDays(item.demoted_on).length > 0;
  }

  function masteryLabel(item) {
    const n = uniqueDays(item && item.correct_days).length;
    const marks = [];
    for (let i = 0; i < MASTER_DAYS; i++) marks.push(i < n ? "■" : "□");
    if (n >= MASTER_DAYS) return marks.join(" ") + "  3/3 · Mastered";
    if (needsReview(item)) return marks.join(" ") + "  " + n + "/3 days · Needs review";
    return marks.join(" ") + "  " + n + "/3 days";
  }

  function touch(item) {
    item.last_seen_at = nowIso();
  }

  function rateCard(progress, word, rating, peeked) {
    const p = normalizeProgress(progress);
    const hanzi = word && word.hanzi ? word.hanzi : String(word || "");
    const city = word && word.city ? word.city : "";
    const item = getItem(p, hanzi, city);
    const today = localToday();
    const result = {
      progress: p,
      item: item,
      note: "",
      mastered: false,
      requeue: false,
      countedDay: false,
    };
    touch(item);
    if (rating === "got_it") {
      item.got_it_count += 1;
      if (!peeked) {
        const blocked = item.removed_days.indexOf(today) >= 0 || item.last_demote_day === today;
        if (blocked) {
          result.note = "Come back on a later day to earn Mastered again.";
        } else if (item.correct_days.indexOf(today) < 0) {
          item.correct_days.push(today);
          item.correct_days = uniqueDays(item.correct_days);
          result.countedDay = true;
          const n = item.correct_days.length;
          if (n >= MASTER_DAYS) {
            result.note = "Mastered — 3 cold days.";
          } else if (n === 1) {
            result.note = "Counted for today — come back tomorrow for day 2/3.";
          } else {
            result.note = "Counted for today — come back tomorrow for day " + (n + 1) + "/3.";
          }
        } else {
          const n = item.correct_days.length;
          if (n >= MASTER_DAYS) result.note = "Already counted today · Mastered.";
          else result.note = "Counted for today — come back tomorrow for day " + (n + 1) + "/3.";
        }
      } else {
        result.note = "Nice practice — try cold without Peek next time.";
      }
    } else if (rating === "shaky") {
      item.shaky_count += 1;
      result.note = "Saved as shaky — it will stay in Weak Words.";
    } else if (rating === "missed") {
      item.missed_count += 1;
      result.requeue = true;
      result.note = "Missed — this word will come back soon.";
      /* A Missed rating on a mastered word drops it one level by removing the
         most recent correct day. Shaky never demotes. At most one demotion
         per word per local day. Re-mastery needs a later date that is not the
         removed day and not the demotion day. */
      if (isMastered(item) && item.last_demote_day !== today) {
        const days = uniqueDays(item.correct_days);
        const removed = days.length ? days[days.length - 1] : "";
        if (removed) {
          item.correct_days = days.filter(function (day) { return day !== removed; });
          if (item.removed_days.indexOf(removed) < 0) item.removed_days.push(removed);
          item.removed_days = uniqueDays(item.removed_days);
          if (item.demoted_on.indexOf(today) < 0) item.demoted_on.push(today);
          item.demoted_on = uniqueDays(item.demoted_on);
          item.last_demote_day = today;
          result.demoted = true;
          result.removedDay = removed;
          result.note = "Missed — Needs review · 2/3 days. Come back on a later day.";
        }
      }
    }
    result.mastered = isMastered(item);
    result.item = item;
    return result;
  }

  function addWeakFromRead(progress, word) {
    const p = normalizeProgress(progress);
    const hanzi = word && word.hanzi ? word.hanzi : String(word || "");
    const item = getItem(p, hanzi, word && word.city);
    item.read_taps += 1;
    touch(item);
    return { progress: p, item: item };
  }

  function addListenReplay(progress, word) {
    const p = normalizeProgress(progress);
    const hanzi = word && word.hanzi ? word.hanzi : String(word || "");
    const item = getItem(p, hanzi, word && word.city);
    item.listen_replays += 1;
    touch(item);
    return { progress: p, item: item };
  }

  function weakScore(item) {
    const it = item || emptyItem("", "");
    const mastered = isMastered(it) ? 0 : 1;
    return it.missed_count * 100000 + it.shaky_count * 1000 + it.read_taps * 10 + mastered;
  }

  function isWeakItem(item) {
    if (!item) return false;
    return item.missed_count > 0 || item.shaky_count > 0 || item.read_taps > 0;
  }

  function catalogWords(deck) {
    const d = deck && deck.words ? deck : builtinDeck();
    const seen = {};
    const out = [];
    function add(w) {
      if (!w || !w.hanzi || seen[w.hanzi]) return;
      seen[w.hanzi] = true;
      out.push(w);
    }
    for (let i = 0; i < d.words.length; i++) add(d.words[i]);
    for (let s = 0; s < READ_SNIPPETS.length; s++) {
      const sn = READ_SNIPPETS[s];
      for (let li = 0; li < sn.lines.length; li++) {
        const line = sn.lines[li];
        for (let ti = 0; ti < line.length; ti++) {
          const t = line[ti];
          if (!t || t.punct || !t.pinyin) continue;
          add({
            city: sn.city,
            hanzi: t.hanzi,
            pinyin: t.pinyin,
            english: t.english,
            breakdown: t.breakdown || "",
          });
        }
      }
    }
    return out;
  }

  function weakWords(progress, deckWords) {
    const p = normalizeProgress(progress);
    const words = Array.isArray(deckWords) ? deckWords.slice() : catalogWords(builtinDeck());
    const seen = {};
    for (let i = 0; i < words.length; i++) seen[words[i].hanzi] = true;
    const keys = Object.keys(p.items);
    for (let i = 0; i < keys.length; i++) {
      const hanzi = keys[i];
      if (seen[hanzi] || !isWeakItem(p.items[hanzi])) continue;
      words.push({
        city: p.items[hanzi].city || "",
        hanzi: hanzi,
        pinyin: "",
        english: hanzi,
        breakdown: "",
      });
      seen[hanzi] = true;
    }
    const list = [];
    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      const item = p.items[w.hanzi];
      if (isWeakItem(item)) list.push({ word: w, item: item, score: weakScore(item) });
    }
    list.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      return a.word.hanzi < b.word.hanzi ? -1 : 1;
    });
    return list;
  }

  function cityProgress(progress, words) {
    const p = normalizeProgress(progress);
    let mastered = 0;
    const total = words.length;
    for (let i = 0; i < words.length; i++) {
      if (isMastered(p.items[words[i].hanzi])) mastered += 1;
    }
    return { mastered: mastered, total: total };
  }

  function extractRemoteWords(remote) {
    if (!remote) return [];
    if (Array.isArray(remote)) return remote;
    const words = Array.isArray(remote.words) ? remote.words.slice() : [];
    if (Array.isArray(remote.removed)) {
      for (let i = 0; i < remote.removed.length; i++) {
        const hanzi = remote.removed[i];
        if (typeof hanzi === "string" && hanzi) words.push({ hanzi: hanzi, removed: true });
        else if (hanzi && typeof hanzi.hanzi === "string") words.push({ hanzi: hanzi.hanzi, removed: true });
      }
    }
    if (words.length) return words;
    if (Array.isArray(remote.items)) return remote.items;
    if (Array.isArray(remote.deck)) return remote.deck;
    if (remote.cities && Array.isArray(remote.cities)) {
      const out = [];
      for (let i = 0; i < remote.cities.length; i++) {
        const c = remote.cities[i];
        const cityId = c.id || c.city;
        const list = Array.isArray(c.words) ? c.words : [];
        for (let j = 0; j < list.length; j++) {
          const w = Object.assign({}, list[j]);
          if (!w.city) w.city = cityId;
          out.push(w);
        }
      }
      return out;
    }
    return [];
  }

  function isHighPriority(w) {
    if (!w) return false;
    if (w.high === true || w.priority === true) return true;
    if (typeof w.priority === "number" && w.priority > 0) return true;
    if (w.priority === "high") return true;
    return false;
  }

  function mergeDeck(builtin, remote) {
    const base = builtin && builtin.words ? builtin : builtinDeck();
    const remoteWords = extractRemoteWords(remote);
    const removed = {};
    const overlay = {};
    for (let i = 0; i < remoteWords.length; i++) {
      const raw = remoteWords[i];
      if (!raw || typeof raw.hanzi !== "string" || !raw.hanzi) continue;
      if (raw.removed === true || raw.removed === 1 || raw.tombstone === true) {
        removed[raw.hanzi] = true;
        continue;
      }
      overlay[raw.hanzi] = {
        city: CITY_IDS.indexOf(raw.city) >= 0 ? raw.city : (raw.city || ""),
        hanzi: raw.hanzi,
        pinyin: typeof raw.pinyin === "string" ? raw.pinyin : "",
        english: typeof raw.english === "string" ? raw.english : "",
        breakdown: typeof raw.breakdown === "string" ? raw.breakdown : "",
        priority: typeof raw.priority === "number" ? raw.priority : (isHighPriority(raw) ? 1 : 0),
        custom: true,
        high: isHighPriority(raw),
      };
    }

    const seen = {};
    const keptBuiltin = [];
    for (let i = 0; i < base.words.length; i++) {
      const w = cloneWord(base.words[i]);
      if (removed[w.hanzi]) continue;
      if (overlay[w.hanzi]) {
        const o = overlay[w.hanzi];
        w.pinyin = o.pinyin || w.pinyin;
        w.english = o.english || w.english;
        w.breakdown = o.breakdown || w.breakdown;
        if (CITY_IDS.indexOf(o.city) >= 0) w.city = o.city;
        w.priority = o.priority;
        w.custom = true;
        w.high = o.high;
      }
      keptBuiltin.push(w);
      seen[w.hanzi] = true;
    }

    const highAdds = [];
    const normalAdds = [];
    const overlayKeys = Object.keys(overlay);
    for (let i = 0; i < overlayKeys.length; i++) {
      const hanzi = overlayKeys[i];
      if (removed[hanzi] || seen[hanzi]) continue;
      const o = overlay[hanzi];
      if (!o.pinyin || !o.english) continue;
      if (CITY_IDS.indexOf(o.city) < 0) o.city = "custom";
      if (o.high) highAdds.push(o);
      else normalAdds.push(o);
      seen[hanzi] = true;
    }
    highAdds.sort(function (a, b) { return (b.priority || 0) - (a.priority || 0); });

    const words = highAdds.concat(keptBuiltin).concat(normalAdds);
    const cities = CITIES.map(function (c) {
      return {
        id: c.id,
        hanzi: c.hanzi,
        pinyin: c.pinyin,
        english: c.english,
        theme: c.theme,
        words: words.filter(function (w) { return w.city === c.id; }),
      };
    });
    return {
      cities: cities,
      words: words,
      snippets: base.snippets || READ_SNIPPETS,
      clips: base.clips || LISTEN_CLIPS,
    };
  }

  function laterIso(a, b) {
    if (!a) return b || "";
    if (!b) return a || "";
    return a >= b ? a : b;
  }

  function mergeProgress(local, remote) {
    const a = normalizeProgress(local);
    const b = normalizeProgress(remote);
    const out = emptyProgress();
    const keys = {};
    Object.keys(a.items).forEach(function (k) { keys[k] = true; });
    Object.keys(b.items).forEach(function (k) { keys[k] = true; });
    Object.keys(keys).forEach(function (hanzi) {
      const L = a.items[hanzi] || emptyItem(hanzi, "");
      const R = b.items[hanzi] || emptyItem(hanzi, "");
      const item = emptyItem(hanzi, L.city || R.city);
      item.city = L.city || R.city;
      item.removed_days = uniqueDays((L.removed_days || []).concat(R.removed_days || []));
      item.demoted_on = uniqueDays((L.demoted_on || []).concat(R.demoted_on || []));
      item.last_demote_day = item.demoted_on.length ? item.demoted_on[item.demoted_on.length - 1] : "";
      /* Union correct days, then keep removed days out so a stale device
         cannot undo a demotion. A later correct day is a new date and stays. */
      item.correct_days = uniqueDays((L.correct_days || []).concat(R.correct_days || [])).filter(function (day) {
        return item.removed_days.indexOf(day) < 0;
      });
      item.got_it_count = Math.max(L.got_it_count, R.got_it_count);
      item.shaky_count = Math.max(L.shaky_count, R.shaky_count);
      item.missed_count = Math.max(L.missed_count, R.missed_count);
      item.read_taps = Math.max(L.read_taps, R.read_taps);
      item.listen_replays = Math.max(L.listen_replays, R.listen_replays);
      item.last_seen_at = laterIso(L.last_seen_at, R.last_seen_at);
      out.items[hanzi] = item;
    });
    return out;
  }

  function progressItemsArray(progress) {
    const p = normalizeProgress(progress);
    return Object.keys(p.items).map(function (k) { return p.items[k]; });
  }

  function cloneProgressItem(item) {
    const src = item || {};
    return {
      hanzi: src.hanzi,
      city: src.city || "",
      correct_days: Array.isArray(src.correct_days) ? src.correct_days.slice() : [],
      removed_days: Array.isArray(src.removed_days) ? src.removed_days.slice() : [],
      demoted_on: Array.isArray(src.demoted_on) ? src.demoted_on.slice() : [],
      last_demote_day: src.last_demote_day || "",
      got_it_count: src.got_it_count || 0,
      shaky_count: src.shaky_count || 0,
      missed_count: src.missed_count || 0,
      read_taps: src.read_taps || 0,
      listen_replays: src.listen_replays || 0,
      last_rating: src.last_rating || null,
      last_seen_at: src.last_seen_at || "",
    };
  }

  function createDirtySync() {
    const versions = {};
    const dirty = {};

    function mark(hanzi) {
      const key = String(hanzi || "");
      if (!key) return;
      versions[key] = (versions[key] || 0) + 1;
      dirty[key] = versions[key];
    }

    function markAll(progress) {
      const p = normalizeProgress(progress);
      Object.keys(p.items).forEach(mark);
    }

    function snapshot(progress, full) {
      const p = normalizeProgress(progress);
      const keys = full ? Object.keys(p.items) : Object.keys(dirty);
      const sentVersions = {};
      const items = [];
      const sentKeys = [];
      for (let i = 0; i < keys.length; i++) {
        const hanzi = keys[i];
        if (!p.items[hanzi]) continue;
        sentKeys.push(hanzi);
        sentVersions[hanzi] = versions[hanzi] || 0;
        items.push(cloneProgressItem(p.items[hanzi]));
      }
      return { keys: sentKeys, items: items, versions: sentVersions, full: !!full };
    }

    function ack(snap) {
      if (!snap || !snap.keys) return;
      for (let i = 0; i < snap.keys.length; i++) {
        const hanzi = snap.keys[i];
        const current = versions[hanzi] || 0;
        const sent = snap.versions && snap.versions[hanzi] != null ? snap.versions[hanzi] : 0;
        if (current === sent) delete dirty[hanzi];
      }
    }

    function dirtyKeys() {
      return Object.keys(dirty);
    }

    function isDirty(hanzi) {
      return Object.prototype.hasOwnProperty.call(dirty, String(hanzi || ""));
    }

    return {
      mark: mark,
      markAll: markAll,
      snapshot: snapshot,
      ack: ack,
      dirtyKeys: dirtyKeys,
      isDirty: isDirty,
    };
  }

  function chunkSnapshot(snap, size) {
    const limit = Math.max(1, Number(size) || SYNC_CHUNK);
    const items = snap && Array.isArray(snap.items) ? snap.items : [];
    const keys = snap && Array.isArray(snap.keys) ? snap.keys : [];
    const chunks = [];
    for (let i = 0; i < items.length; i += limit) {
      const chunkKeys = keys.slice(i, i + limit);
      const versions = {};
      for (let k = 0; k < chunkKeys.length; k++) {
        const key = chunkKeys[k];
        versions[key] = snap.versions && snap.versions[key] != null ? snap.versions[key] : 0;
      }
      chunks.push({
        keys: chunkKeys,
        items: items.slice(i, i + limit),
        versions: versions,
        full: !!(snap && snap.full),
      });
    }
    return chunks;
  }

  async function pushDirtyChunks(dirty, snap, sendChunk) {
    const chunks = chunkSnapshot(snap, SYNC_CHUNK);
    if (!chunks.length) return { ok: true, chunks: 0, acked: 0 };
    let acked = 0;
    for (let i = 0; i < chunks.length; i++) {
      let result;
      try {
        result = await sendChunk(chunks[i], i, chunks.length);
      } catch (err) {
        return { ok: false, chunks: chunks.length, acked: acked, error: err };
      }
      if (!result || result.ok !== true) {
        return {
          ok: false,
          chunks: chunks.length,
          acked: acked,
          status: result && result.status,
        };
      }
      if (dirty && typeof dirty.ack === "function") dirty.ack(chunks[i]);
      acked += 1;
    }
    return { ok: true, chunks: chunks.length, acked: acked };
  }

  function resolveDeck(builtin, cache, fetched) {
    if (fetched) return mergeDeck(builtin || builtinDeck(), fetched);
    if (cache) return mergeDeck(builtin || builtinDeck(), cache);
    return mergeDeck(builtin || builtinDeck(), null);
  }

  function freshPeekState() {
    return { peeked: false };
  }

  function snippetsFor(cityId) {
    return READ_SNIPPETS.filter(function (s) { return s.city === cityId; });
  }

  function clipsFor(cityId) {
    return LISTEN_CLIPS.filter(function (s) { return s.city === cityId; });
  }

  function wordsFor(deck, cityId) {
    const d = deck && deck.words ? deck : builtinDeck();
    return d.words.filter(function (w) { return w.city === cityId; });
  }

  return {
    STORAGE_PROGRESS: STORAGE_PROGRESS,
    STORAGE_DECK: STORAGE_DECK,
    STORAGE_AUTH: STORAGE_AUTH,
    API_BASE: API_BASE,
    MASTER_DAYS: MASTER_DAYS,
    SYNC_CHUNK: SYNC_CHUNK,
    CITY_IDS: CITY_IDS,
    CITIES: CITIES,
    BUILTIN_WORDS: BUILTIN_WORDS,
    READ_SNIPPETS: READ_SNIPPETS,
    LISTEN_CLIPS: LISTEN_CLIPS,
    setClock: setClock,
    resetClock: resetClock,
    localToday: localToday,
    nowIso: nowIso,
    cityById: cityById,
    builtinDeck: builtinDeck,
    emptyItem: emptyItem,
    emptyProgress: emptyProgress,
    normalizeProgress: normalizeProgress,
    getItem: getItem,
    isMastered: isMastered,
    needsReview: needsReview,
    masteryLabel: masteryLabel,
    rateCard: rateCard,
    addWeakFromRead: addWeakFromRead,
    addListenReplay: addListenReplay,
    weakWords: weakWords,
    weakScore: weakScore,
    isWeakItem: isWeakItem,
    cityProgress: cityProgress,
    mergeDeck: mergeDeck,
    mergeProgress: mergeProgress,
    progressItemsArray: progressItemsArray,
    createDirtySync: createDirtySync,
    chunkSnapshot: chunkSnapshot,
    pushDirtyChunks: pushDirtyChunks,
    resolveDeck: resolveDeck,
    extractRemoteWords: extractRemoteWords,
    freshPeekState: freshPeekState,
    snippetsFor: snippetsFor,
    clipsFor: clipsFor,
    wordsFor: wordsFor,
    catalogWords: catalogWords,
  };
});
