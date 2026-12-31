/*!
 * stories.v1.js - 怪談白物語 進行ボード (sample stories) - i18n:off
 *
 * Three short ghost stories written for this tool (not taken from the rulebook or from anywhere else),
 * each with ten keywords, in Japanese, English and Korean. The texts are data in every language, so
 * this file is skipped by i18n-check.js: pick a language with get(key, lang) instead of t().
 * Every keyword must appear in its story as written (_dev/test.js checks it).
 */
(function () {
  "use strict";

  const STORIES = [
    {
      key: "steps",
      ja: {
        title: "踊り場の噂",
        text: [
          "これは、私が通っていた高校の、西階段の話です。",
          "",
          "西階段は、十二段ごとに踊り場がある、古くて薄暗い階段でした。ところが、午前零時に一人で上ると、なぜか一段増えて十三段になる。十三段目に足をかけた人は、二度と下りてこられない。そんな噂がありました。",
          "",
          "文化祭の準備で遅くなった夜、友人のKが「確かめてくる」と言って、懐中電灯を持って西階段を上っていきました。",
          "",
          "しばらくすると、上のほうから足音が聞こえてきました。Kの足音とは別の、裸足でぺたぺたと歩く音です。",
          "",
          "下で待っていた私たちからも、踊り場の鏡が見えました。懐中電灯の光が、鏡をちらちらと照らしています。その鏡の中、Kの後ろに、うつむいた誰かがもう一人映っていたんです。",
          "",
          "次の朝、十三段目のあたりに、上履きが片方だけ落ちていました。かかとには、マジックで書いたKの名前。上履きには、白い手の跡がべったりと残っていました。",
          "",
          "Kは、今も見つかっていません。",
        ].join("\n"),
        keywords: ["西階段", "午前零時", "十三段目", "懐中電灯", "足音", "裸足", "鏡", "上履き", "名前", "白い手"],
      },
      en: {
        title: "The Rumor on the Landing",
        text: [
          "This is about the west stairway at the high school I went to.",
          "",
          "The west stairway was old and dim, with a landing after every twelve steps. But there was a rumor: if you climbed it alone at midnight, there would somehow be one more step, thirteen in all. And whoever set foot on the thirteenth step would never come back down.",
          "",
          "One night we stayed late getting ready for the school festival. My friend K said, \"I'll go and check,\" took a flashlight, and went up the west stairway.",
          "",
          "After a while we heard footsteps from above. Not K's footsteps: the soft slap of someone walking in bare feet.",
          "",
          "From where we waited below, we could see the mirror on the landing, flickering in the flashlight beam. In that mirror, behind K, stood someone else, head bowed.",
          "",
          "The next morning, one indoor shoe lay near the thirteenth step. K's name was written on the heel in marker. And on the shoe was the print of a white hand.",
          "",
          "K has never been found.",
        ].join("\n"),
        keywords: ["west stairway", "midnight", "thirteenth step", "flashlight", "footsteps", "bare feet", "mirror", "indoor shoe", "name", "white hand"],
      },
      ko: {
        title: "층계참의 소문",
        text: [
          "이건 내가 다니던 고등학교의 서쪽 계단 이야기입니다.",
          "",
          "서쪽 계단은 열두 칸마다 층계참이 있는, 오래되고 어둑한 계단이었습니다. 그런데 자정에 혼자 올라가면 어째서인지 한 칸이 늘어 열세 칸이 된다는 소문이 있었습니다. 열세 번째 계단에 발을 올린 사람은 두 번 다시 내려오지 못한다고 했습니다.",
          "",
          "축제 준비로 늦게까지 남은 밤, 친구 K가 \"확인하고 올게\"라며 손전등을 들고 서쪽 계단을 올라갔습니다.",
          "",
          "잠시 후 위쪽에서 발소리가 들려왔습니다. K의 발소리와는 다른, 맨발로 걷는 소리였습니다.",
          "",
          "아래에서 기다리던 우리에게도 층계참의 거울이 보였습니다. 손전등 불빛이 거울을 어른어른 비추고 있었습니다. 그 거울 속, K의 뒤에 고개를 숙인 누군가가 한 명 더 비치고 있었습니다.",
          "",
          "다음 날 아침, 열세 번째 계단 근처에 실내화가 한 짝만 떨어져 있었습니다. 뒤꿈치에는 매직으로 쓴 K의 이름. 그리고 실내화에는 하얀 손 자국이 선명하게 남아 있었습니다.",
          "",
          "K는 지금도 발견되지 않았습니다.",
        ].join("\n"),
        keywords: ["서쪽 계단", "자정", "열세 번째 계단", "손전등", "발소리", "맨발", "거울", "실내화", "이름", "하얀 손"],
      },
    },
    {
      key: "laundry",
      ja: {
        title: "深夜のコインランドリー",
        text: [
          "家の近くに、二十四時間開いているコインランドリーがあります。",
          "",
          "ある晩、終電で帰った私は、たまった洗濯物を抱えて店に入りました。客は誰もいません。天井の蛍光灯が一本だけ、じじ、じじ、と点滅していました。",
          "",
          "いちばん奥の乾燥機だけが、誰も使っていないのに回っていました。丸い窓の向こうで、何か黒いものがぐるぐる回っています。よく見るとそれは、長い黒髪の束でした。",
          "",
          "気味が悪くなってベンチに座り直すと、背中のほうから、こん、こん、とガラスを叩く音がします。振り返っても、外には真っ暗な駐車場があるだけでした。",
          "",
          "ところが、もう一度乾燥機に目をやると、回る髪のすき間から、こちらを見上げる目がのぞいていたんです。",
          "",
          "私は洗濯物も置いたまま、店を飛び出しました。",
          "",
          "次の日、取りに戻ると、私のシャツはきれいに畳まれて、台の上に置いてありました。いちばん上のシャツには、濡れた黒髪が一本だけ、のっていました。",
        ].join("\n"),
        keywords: ["終電", "洗濯物", "蛍光灯", "乾燥機", "丸い窓", "黒髪", "ガラスを叩く音", "駐車場", "見上げる目", "シャツ"],
      },
      en: {
        title: "The Laundromat at Midnight",
        text: [
          "Near my place there is a laundromat that stays open twenty-four hours.",
          "",
          "One night I came home on the last train, grabbed my pile of laundry, and went in. Nobody else was there. A single fluorescent light on the ceiling buzzed and flickered.",
          "",
          "Only the dryer at the very back was running, though no one was using it. Behind its round window, something black was tumbling around and around. Looking closer, I saw it was a bundle of long black hair.",
          "",
          "Feeling uneasy, I sat back down on the bench. Then, from behind me, came a knock on the glass: tap, tap. I turned around, but outside there was only the dark parking lot.",
          "",
          "When I looked at the dryer again, an eye was peering up at me through the tumbling hair.",
          "",
          "I ran out, leaving my laundry behind.",
          "",
          "The next day I went back for it. My shirts had been folded neatly and left on the table. On the top shirt lay a single strand of wet black hair.",
        ].join("\n"),
        keywords: ["last train", "laundry", "fluorescent light", "dryer", "round window", "black hair", "knock on the glass", "parking lot", "eye", "shirt"],
      },
      ko: {
        title: "한밤의 코인 빨래방",
        text: [
          "집 근처에 24시간 문을 여는 코인 빨래방이 있습니다.",
          "",
          "어느 날 밤, 막차를 타고 돌아온 나는 쌓인 빨랫감을 안고 가게에 들어갔습니다. 손님은 아무도 없었습니다. 천장의 형광등 하나가 지지직거리며 깜빡이고 있었습니다.",
          "",
          "맨 안쪽의 건조기만이, 아무도 쓰지 않는데 돌아가고 있었습니다. 둥근 창 너머에서 무언가 검은 것이 빙글빙글 돌고 있었습니다. 자세히 보니 그것은 긴 검은 머리카락 뭉치였습니다.",
          "",
          "기분이 나빠져 벤치에 다시 앉자, 등 뒤에서 똑, 똑, 유리를 두드리는 소리가 났습니다. 돌아봐도 밖에는 캄캄한 주차장이 있을 뿐이었습니다.",
          "",
          "그런데 다시 건조기를 보니, 돌아가는 머리카락 사이로 이쪽을 올려다보는 눈이 엿보고 있었습니다.",
          "",
          "나는 빨랫감도 두고 가게를 뛰쳐나왔습니다.",
          "",
          "다음 날 가지러 가 보니, 내 셔츠는 깔끔하게 개어져 테이블 위에 놓여 있었습니다. 맨 위의 셔츠에는 젖은 검은 머리카락이 한 가닥 얹혀 있었습니다.",
        ].join("\n"),
        keywords: ["막차", "빨랫감", "형광등", "건조기", "둥근 창", "검은 머리카락", "유리를 두드리는 소리", "주차장", "올려다보는 눈", "셔츠"],
      },
    },
    {
      key: "closet",
      ja: {
        title: "ここのつまで",
        text: [
          "夏休みに、田舎の祖母の家に泊まったときのことです。",
          "",
          "古い家で、私が寝かされた奥の和室には、大きな押し入れがありました。祖母は「押し入れの上の段だけは、開けてはいけないよ」とだけ言いました。",
          "",
          "夜中にふと目が覚めると、押し入れの襖が、指一本ぶんだけ開いていました。すき間の奥は真っ暗で、なぜか線香のにおいがします。",
          "",
          "そのとき、すき間の向こうで、小さな声が数を数えはじめました。「ひとつ、ふたつ、みっつ……」",
          "",
          "声が「ここのつ」まで来たところで、私はたまらず布団をかぶりました。",
          "",
          "朝になってそのことを話すと、祖母は黙って、押し入れの上の段を開けてくれました。中には古い木箱がひとつ。ふたを開けると、白い着物の人形が九体、並んでいました。",
          "",
          "十体目の場所だけが、空っぽでした。",
          "",
          "祖母は私の顔をじっと見て、「あんた、返事はしなかったろうね」と言いました。",
        ].join("\n"),
        keywords: ["祖母", "押し入れ", "上の段", "襖", "線香", "小さな声", "布団", "木箱", "白い着物", "人形"],
      },
      en: {
        title: "Up to Nine",
        text: [
          "This happened one summer vacation, when I stayed at my grandma's house in the countryside.",
          "",
          "It was an old house. In the back room where I slept there was a big closet. Grandma told me only one thing: \"Never open the upper shelf of the closet.\"",
          "",
          "In the middle of the night I woke up. The sliding door of the closet was open, just one finger's width. The gap was pitch black, and somehow it smelled of incense.",
          "",
          "Then, from beyond the gap, a small voice began to count. \"One, two, three...\"",
          "",
          "When the voice reached \"nine,\" I couldn't stand it and pulled the futon over my head.",
          "",
          "In the morning I told grandma about it. Without a word, she opened the upper shelf of the closet. Inside was an old wooden box. When she lifted the lid, there were nine dolls in a row, each in a white kimono.",
          "",
          "Only the place for the tenth was empty.",
          "",
          "Grandma stared at my face. \"You didn't answer it, did you?\"",
        ].join("\n"),
        keywords: ["grandma", "closet", "upper shelf", "sliding door", "incense", "small voice", "futon", "wooden box", "white kimono", "dolls"],
      },
      ko: {
        title: "아홉까지",
        text: [
          "여름방학에 시골 할머니 댁에서 묵었을 때의 일입니다.",
          "",
          "오래된 집이었고, 내가 자게 된 안쪽 다다미방에는 커다란 벽장이 있었습니다. 할머니는 \"벽장 위 칸만은 열면 안 된다\"라고만 하셨습니다.",
          "",
          "한밤중에 문득 눈을 뜨니, 벽장의 미닫이문이 손가락 하나만큼 열려 있었습니다. 틈 안쪽은 새카맣고, 왠지 향 냄새가 났습니다.",
          "",
          "그때 틈 너머에서 작은 목소리가 수를 세기 시작했습니다. \"하나, 둘, 셋……\"",
          "",
          "목소리가 \"아홉\"까지 왔을 때, 나는 참지 못하고 이불을 뒤집어썼습니다.",
          "",
          "아침이 되어 그 이야기를 하자, 할머니는 말없이 벽장 위 칸을 열어 주셨습니다. 안에는 낡은 나무 상자가 하나. 뚜껑을 열자, 하얀 기모노를 입은 인형이 아홉 개 나란히 놓여 있었습니다.",
          "",
          "열 번째 자리만 비어 있었습니다.",
          "",
          "할머니는 내 얼굴을 빤히 보시더니 \"너, 대답은 안 했겠지?\"라고 하셨습니다.",
        ].join("\n"),
        keywords: ["할머니", "벽장", "위 칸", "미닫이문", "향 냄새", "작은 목소리", "이불", "나무 상자", "하얀 기모노", "인형"],
      },
    },
  ];

  const pick = (story, lang) => story[lang] || story.ja;

  window.HakuStories = {
    /** [{ key, title }] in the given language, for the pull-down. */
    list: lang => STORIES.map(s => ({ key: s.key, title: pick(s, lang).title })),
    /** { title, text, keywords } of one story in the given language, or null. */
    get(key, lang) {
      const s = STORIES.find(x => x.key === key);
      if (!s) return null;
      const v = pick(s, lang);
      return { title: v.title, text: v.text, keywords: v.keywords.slice() };
    },
    keys: () => STORIES.map(s => s.key),
    languages: ["ja", "en", "ko"],
  };
})();
