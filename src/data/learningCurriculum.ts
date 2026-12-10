/**
 * Duolingo-style 18-Unit CEFR Curriculum (A1 -> C2, 7,000 JSL Words)
 * with strict unit locking, pass/fail Jump-Ahead Exams (飛び級試験),
 * and adaptive unmastered-word mastery drills.
 */
import {
  SIGN_BY_ID,
  SIGNS_BY_CATEGORY,
  type CefrLevel,
  type SignEntry,
} from './signDictionary';

export type LessonNodeKind = 'lesson' | 'practice' | 'chest' | 'review' | 'jump-exam' | 'vocab-drill';

export interface LessonNode {
  id: string;
  unitId: string;
  title: string;
  subtitle: string;
  kind: LessonNodeKind;
  signIds: string[];
  xpReward: number;
  targetUnitId?: string;
}

/**
 * Pure visual pose/motion/expression signature used to guarantee that
 * visual quizzes and match-pairs NEVER show duplicate-looking 3D signs.
 */
export function getSignVisualSignature(s: SignEntry): string {
  const kf0 = s.keyframes[0];
  const kfm = s.keyframes[Math.floor(s.keyframes.length / 2)] || kf0;
  const kf1 = s.keyframes[s.keyframes.length - 1] || kfm;
  // Pure pose/handshape/trajectory/arrow signature (excludes subtle facial expression
  // so two signs with identical hand/arm poses NEVER collide in visual quizzes or match-pairs!)
  return [
    s.motionArrow,
    kf0?.left.shape || '',
    kf0?.right.shape || '',
    kfm?.left.shape || '',
    kfm?.right.shape || '',
    kf0 ? `${kf0.right.x.toFixed(2)},${kf0.right.y.toFixed(2)}` : '',
    kfm
      ? `${kfm.left.x.toFixed(2)},${kfm.left.y.toFixed(2)},${kfm.right.x.toFixed(2)},${kfm.right.y.toFixed(2)}`
      : '',
    kf1 ? `${kf1.right.x.toFixed(2)},${kf1.right.y.toFixed(2)}` : '',
  ].join('|');
}

export interface CurriculumUnit {
  id: string;
  catKey: string;
  number: number;
  cefr: CefrLevel;
  title: string;
  guideTip: string;
  accentColor: string;
  accentDark: string;
  softBg: string;
  totalWords: number;
  nodes: LessonNode[];
}

interface UnitBlueprint {
  id: string;
  catKey: string;
  number: number;
  cefr: CefrLevel;
  title: string;
  guideTip: string;
  accentColor: string;
  accentDark: string;
  softBg: string;
  lessonTitles: [string, string, string, string];
}

const UNIT_BLUEPRINTS: UnitBlueprint[] = [
  // ===== CEFR A1: 入門 =====
  {
    id: 'unit-1',
    catKey: 'u1',
    number: 1,
    cefr: 'A1',
    title: 'あいさつ・基本',
    guideTip: '手の動き＋笑顔・うなずき（NMM）がセット。',
    accentColor: '#58CC02',
    accentDark: '#46A302',
    softBg: '#EFFAE6',
    lessonTitles: ['基本あいさつ', '自己紹介', '指示語・問いかけ', '基本のやりとり'],
  },
  {
    id: 'unit-2',
    catKey: 'u2',
    number: 2,
    cefr: 'A1',
    title: '返事・数・時間',
    guideTip: '肯定＝うなずき／否定＝首振り／疑問＝眉上げ。',
    accentColor: '#1CB0F6',
    accentDark: '#1488C4',
    softBg: '#E7F6FE',
    lessonTitles: ['返事・基本応答', '数字と数量', '時刻と曜日', '暦と期間'],
  },
  {
    id: 'unit-3',
    catKey: 'u3',
    number: 3,
    cefr: 'A1',
    title: '家族・人・暮らし',
    guideTip: '親指は男性、小指は女性を表す基本ルール。',
    accentColor: '#00CD9C',
    accentDark: '#009E78',
    softBg: '#E4FAF4',
    lessonTitles: ['家族と仲間', '学校と職業', '身の回りの物', '暮らしと生き物'],
  },
  // ===== CEFR A2: 初級 =====
  {
    id: 'unit-4',
    catKey: 'u4',
    number: 4,
    cefr: 'A2',
    title: '毎日の動作・生活',
    guideTip: '動詞は動かす向きで「誰から誰へ」を示せます。',
    accentColor: '#FF9600',
    accentDark: '#CC7800',
    softBg: '#FFF4E0',
    lessonTitles: ['基本動作', '読み書き・伝達', '家事・暮らし', '日常のやりとり'],
  },
  {
    id: 'unit-5',
    catKey: 'u5',
    number: 5,
    cefr: 'A2',
    title: '場所・交通・天気',
    guideTip: '空間に位置を置いてから移動方向を指します。',
    accentColor: '#2A8C82',
    accentDark: '#1E6B63',
    softBg: '#E6F4F2',
    lessonTitles: ['建物・街', '乗り物と道', '天気と自然', '方向と空間'],
  },
  {
    id: 'unit-6',
    catKey: 'u6',
    number: 6,
    cefr: 'A2',
    title: '食・買い物・趣味',
    guideTip: '味や温度は顔の表情と合わせて表現します。',
    accentColor: '#E05A47',
    accentDark: '#B84030',
    softBg: '#FDECE9',
    lessonTitles: ['食べ物・飲み物', '味と買い物', '衣類と色', '趣味と遊び'],
  },
  // ===== CEFR B1: 中級 =====
  {
    id: 'unit-7',
    catKey: 'u7',
    number: 7,
    cefr: 'B1',
    title: '気持ち・性格・表現',
    guideTip: '表情の強弱と動きの速さで感情の深さを表現。',
    accentColor: '#FF4B8B',
    accentDark: '#CC336B',
    softBg: '#FFEAF2',
    lessonTitles: ['喜怒哀楽', '性格と態度', '心の動き', '豊かな形容'],
  },
  {
    id: 'unit-8',
    catKey: 'u8',
    number: 8,
    cefr: 'B1',
    title: '論理・接続・比較',
    guideTip: '「しかし」「もし」は眉上げや間（ま）で節を区切る。',
    accentColor: '#6366F1',
    accentDark: '#4338CA',
    softBg: '#EEF2FF',
    lessonTitles: ['疑問・接続', '比較と程度', '原因と結果', '条件と抽象語'],
  },
  {
    id: 'unit-9',
    catKey: 'u9',
    number: 9,
    cefr: 'B1',
    title: '健康・医療・防災',
    guideTip: '緊急時は視線を強く合わせ、大きく明確に表現。',
    accentColor: '#EF4444',
    accentDark: '#B91C1C',
    softBg: '#FEE2E2',
    lessonTitles: ['情報保障・支援', '体調と医療', '防災と安全', '体と暮らし'],
  },
  // ===== CEFR B2: 大学・実務 =====
  {
    id: 'unit-10',
    catKey: 'u10',
    number: 10,
    cefr: 'B2',
    title: '社会・政治・環境',
    guideTip: '抽象語は空間の広がり・循環・対比で視覚化。',
    accentColor: '#0EA5E9',
    accentDark: '#0369A1',
    softBg: '#E0F2FE',
    lessonTitles: ['社会・権利', '政治と制度', '環境と国際', '文化とメディア'],
  },
  {
    id: 'unit-11',
    catKey: 'u11',
    number: 11,
    cefr: 'B2',
    title: '大学・ゼミ・議論',
    guideTip: '発表・議論では聴衆への視線配分が重要。',
    accentColor: '#0D9488',
    accentDark: '#115E59',
    softBg: '#CCFBF1',
    lessonTitles: ['講義・発表', '議論と提案', '論文と分析', '思考と解決'],
  },
  {
    id: 'unit-12',
    catKey: 'u12',
    number: 12,
    cefr: 'B2',
    title: '経済・企業・ビジネス',
    guideTip: '取引・流通は左右の空間を行き来させて表現。',
    accentColor: '#D97706',
    accentDark: '#B45309',
    softBg: '#FEF3C7',
    lessonTitles: ['市場と経済', '企業と経営', '契約と会計', 'キャリアと産業'],
  },
  // ===== CEFR C1: 学術・研究 =====
  {
    id: 'unit-13',
    catKey: 'u13',
    number: 13,
    cefr: 'C1',
    title: '科学・数理・論理',
    guideTip: '仮説→実験→データ→結論を空間の左から右へ配置。',
    accentColor: '#7C3AED',
    accentDark: '#5B21B6',
    softBg: '#F3EEFF',
    lessonTitles: ['仮説と実験', '統計と数理', '物理と化学', '証明と法則'],
  },
  {
    id: 'unit-14',
    catKey: 'u14',
    number: 14,
    cefr: 'C1',
    title: 'IT・AI・工学・自然',
    guideTip: '構造・連動は両手を組み合わせて立体的に提示。',
    accentColor: '#2563EB',
    accentDark: '#1D4ED8',
    softBg: '#DBEAFE',
    lessonTitles: ['情報とAI', '工学と装置', '建築と通信', '地球と宇宙'],
  },
  {
    id: 'unit-15',
    catKey: 'u15',
    number: 15,
    cefr: 'C1',
    title: '人文・哲学・言語',
    guideTip: '複合手話（例：心理学＝心＋理論＋学）を意識して表現。',
    accentColor: '#9333EA',
    accentDark: '#7E22CE',
    softBg: '#F3E8FF',
    lessonTitles: ['哲学と倫理', '言語と文学', '歴史と思想', '芸術と宗教'],
  },
  // ===== CEFR C2: 高度専門 =====
  {
    id: 'unit-16',
    catKey: 'u16',
    number: 16,
    cefr: 'C2',
    title: '医学・生命・臨床',
    guideTip: '身体部位を指し示してから症状・機序を複合表現。',
    accentColor: '#DC2626',
    accentDark: '#991B1B',
    softBg: '#FEE2E2',
    lessonTitles: ['臨床と診断', '生命と遺伝', '神経と心理', '器官と免疫'],
  },
  {
    id: 'unit-17',
    catKey: 'u17',
    number: 17,
    cefr: 'C2',
    title: '法学・金融・国際',
    guideTip: '基準・規範を示す手刀と対比空間で条文構造を表現。',
    accentColor: '#0F766E',
    accentDark: '#115E59',
    softBg: '#CCFBF1',
    lessonTitles: ['憲法と司法', '国際と外交', '金融と財政', '契約と訴訟'],
  },
  {
    id: 'unit-18',
    catKey: 'u18',
    number: 18,
    cefr: 'C2',
    title: '最先端研究・論文表現',
    guideTip: '複合手話と明確な口型・間を組み合わせて精密に伝達。',
    accentColor: '#4F46E5',
    accentDark: '#3730A3',
    softBg: '#E0E7FF',
    lessonTitles: ['概念と理論枠組', '学術論文表現', '高度抽象語彙', '専門総仕上げ'],
  },
];

function assignLessonSlot(catKey: string, sign: SignEntry, fallbackIdx: number): 0 | 1 | 2 | 3 {
  const w = sign.word;
  const en = sign.english.toLowerCase();

  switch (catKey) {
    case 'u1': // ['基本あいさつ', '自己紹介', '指示語・問いかけ', '基本のやりとり']
      if (/^(こんにちは|ありがとう|おはよう|こんばんは|さようなら|またね|おやすみ|いってきます|いってらっしゃい|ただいま|おかえり|おめでとう|お疲れ様|ごめんなさい|ごめん|ごめんください|すみません|すいません|挨拶|あいさつ|お礼|感謝|謝罪|申し訳|乾杯|いらっしゃい|ようこそ|ごちそうさま|いただきます|サンキュー|バイバイ|ハロー|もしもし|お大事に|お久しぶり|久しぶり|失礼)/.test(w)) return 0;
      if (/^(はじめまして|よろしく|私|わたし|あなた|名前|出身|日本|東京|住む|年齢|趣味|仕事|自己紹介|紹介|僕|ぼく|君|きみ|彼|彼女|自分|みんな|皆さん|苗字|名字|姓名|国籍|誕生日|生年月日|住所|特技)/.test(w)) return 1;
      if (/^(これ|それ|あれ|どれ|この|その|あの|どの|ここ|そこ|あそこ|こちら|そちら|あちら|どちら|こんな|そんな|あんな|どんな|どなた|何|質問|あれこれ)/.test(w)) return 2;
      return 3;

    case 'u2': // ['返事・基本応答', '数字と数量', '時刻と曜日', '暦と期間']
      if (/^(はい|いいえ|大丈夫|お願いします|わかりました|わかりません|ノー|了解|承知|少し|半分|全部|全て|すべて|最初|最後)/.test(w)) return 0;
      if (/^([0-9０-９]+|零|ゼロ|一|二|三|四|五|六|七|八|九|十|百|千|万|億|兆|一つ|二つ|三つ|四つ|五つ|六つ|七つ|八つ|九つ|番|番号|番目|回数|合計|偶数|奇数|小数|分数|多数|少数|一人|二人)/.test(w) || /\b(number|counter|ordinal|zero|one|two|three|four|five|ten|hundred|thousand|even|odd|fraction|decimal|total)\b/.test(en)) return 1;
      if (/(曜日|朝|昼|夕|晩|夜|午前|午後|正午|深夜|早朝|時間|時刻|時計|秒|分|今日|昨日|明日|一昨日|明後日|今|いつ|平日|祝日|休日|週末|定休日)/.test(w)) return 2;
      return 3;

    case 'u3': // ['家族と仲間', '学校と職業', '身の回りの物', '暮らしと生き物']
      if (/(家族|父|母|兄|姉|弟|妹|親|祖父|祖母|孫|親戚|夫|妻|夫婦|結婚|子ども|子供|赤ちゃん|息子|娘|子息|友達|友人|仲間|親友|恋人|彼女|彼氏|チーム|みんな|一人|人|大人|男性|女性|男|女|若者|老人|青少年|先祖|跡継ぎ|旦那|おふくろ|パパ|ママ)/.test(w)) return 0;
      if (/(先生|教師|講師|学生|生徒|児童|同級生|先輩|後輩|会社員|医者|看護師|通訳|店員|警察|警官|おまわりさん|消防士|運転手|農家|漁師|女優|俳優|ろう者|聴者|客|新人|受付|紳士|淑女)/.test(w)) return 1;
      if (/(机|椅子|テーブル|ベッド|寝台|布団|枕|毛布|カーテン|鏡|時計|眼鏡|メガネ|傘|かばん|鞄|バッグ|財布|鍵|箱|袋|瓶|缶|紙|ノート|鉛筆|ペン|消しゴム|ハサミ|定規|封筒|切手|はがき|手紙|本|雑誌|新聞|辞書|辞典|石鹸|タオル|ハンカチ|ティッシュ|灰皿|ブラシ|針|糸|扇子|人形|おもちゃ|絵の具|釘|ホース|釜)/.test(w)) return 2;
      return 3;

    case 'u4': // ['基本動作', '読み書き・伝達', '家事・暮らし', '日常のやりとり']
      if (/^(食べる|飲む|寝る|眠る|起きる|行く|来る|帰る|見る|聞く|歩く|走る|泳ぐ|座る|立つ|乗る|降りる|乗り換える|入る|出る|動く|止まる|止める|休む|向かう|振り返る|進む|滑る)/.test(w)) return 0;
      if (/^(話す|書く|読む|勉強|覚える|忘れる|教える|伝える|説明|質問|答える|呼ぶ|調べる|考える|探す|見つける|選ぶ|決める|見直す|合図|拝見|確認|数える)/.test(w)) return 1;
      if (/^(作る|使う|洗う|掃除|洗濯|料理|片付ける|整理|修理|直す|開ける|閉める|持つ|置く|切る|貼る|張る|折る|織る|運ぶ|働く|準備|荷造り|手入れ|生活|習慣|飾る|捨てる|濡らす|煮える|扇ぐ)$/.test(w)) return 2;
      return 3;

    case 'u5': // ['建物・街', '乗り物と道', '天気と自然', '方向と空間']
      if (/(家|自宅|アパート|マンション|別荘|倉庫|部屋|居間|茶の間|廊下|玄関|階段|屋上|壁|床|天井|窓|ドア|扉|門|庭|学校|大学|図書館|美術館|博物館|旅館|ホテル|銀行|郵便局|交番|役所|大使館|事務所|会社|工場|農場|店|公園|広場|トイレ|会場|会議室|式場|会館|街|町|村|市|県|国|外国|海外|都市|田舎|地域|漁村)/.test(w)) return 0;
      if (/(電車|バス|車|自動車|自転車|飛行機|船|船舶|地下鉄|新幹線|タクシー|トラック|バイク|乗り物|切符|駅|ホーム|空港|飛行場|道|道路|通り|交差点|歩道|人通り|橋|鉄橋|港|信号|沿線|ガソリン|運転|駐車|乗車|下車|乗り換え|出発|到着|往復|片道|地図)/.test(w)) return 1;
      if (/(晴れ|晴れる|曇り|雨|雪|風|天気|気候|気温|台風|雷|霧|霜|虹|雲|大空|青空|星空|夜空|空模様|^空$|太陽|日光|夕日|月|星|山|川|海|湖|池|滝|森|林|木|花見|花火|生け花|草花|花束|^花$|草|葉|苗|種|土|石|岩|砂|島|半島|岸|海岸|浜|渚|潮|春|夏|秋|冬|季節|梅雨|暑い|寒い|涼しい|涼む|暖かい|温かい|冷たい|自然|景色|風景|丘陵|水源|排水)/.test(w)) return 2;
      return 3;

    case 'u6': // ['食べ物・飲み物', '味と買い物', '衣類と色', '趣味と遊び']
      if (/(ご飯|ごはん|飯|米|パン|麺|うどん|そば|ラーメン|カレー|寿司|肉|魚|卵|野菜|果物|りんご|みかん|バナナ|弁当|給食|お菓子|ケーキ|アイスクリーム|バター|ジャム|スープ|サラダ|ハンバーグ|イクラ|おかず|お昼|おやつ|料理|調理|食事|朝食|昼食|夕食|食料品|食材|水|お茶|紅茶|コーヒー|珈琲|牛乳|ミルク|ジュース|お酒|酒|ビール|ワイン|ウイスキー|カクテル|飲|箸|スプーン|フォーク|カップ|コップ|皿|茶碗|鍋|一杯|召し上がる)/.test(w)) return 0;
      if (/(おいしい|まずい|甘い|辛い|苦い|酸っぱい|塩辛い|生臭い|熱い|冷たい|味|匂い|香り|塩|砂糖|醤油|味噌|油|買い物|買物|店|食堂|レストラン|喫茶店|メニュー|注文|値段|価格|お金|円|カード|お釣り|割引|無料|有料|安い|高い|レジ|領収書)/.test(w)) return 1;
      if (/(服|上着|洋服|着物|シャツ|セーター|コート|ジャケット|背広|スーツ|ズボン|スカート|下着|ドレス|靴|靴下|ブーツ|帽子|手袋|マフラー|ネクタイ|ポケット|ボタン|毛糸|着る|脱ぐ|履く|かぶる|着替え|赤|青|白|黒|黄|緑|茶色|紫|ピンク|オレンジ|灰色|グレー|銀色|金色|黄金|色|カラー)/.test(w)) return 2;
      return 3;

    case 'u7': // ['喜怒哀楽', '性格と態度', '心の動き', '豊かな形容']
      if (/(好き|嫌い|嬉しい|楽しい|悲しい|怒る|驚く|怖い|愛|恋|喜|笑|泣|怒|驚|寂|悔|羨|憎|面白|つまらない|感動|幸せ|幸福|不満|満足)/.test(w)) return 0;
      if (/(優しい|厳しい|真面目|親切|丁寧|正直|誠実|熱心|積極|消極|善良|卑怯|臆病|意地悪|立派|格好|性格|態度|我慢|努力|頑張る|辛抱|粘り|熱意|勇気|自信|誇り|尊敬|信頼|信用|信じる|甘える|甘やかす)/.test(w)) return 1;
      if (/(心配|安心|緊張|期待|希望|夢|悩|憂|鬱|焦|呆|気持|気分|気の毒|気に入る|気づく|好意|情け|思う|考える|願|望|疲れた|元気|眠い|忙しい|暇|ため息|愚痴|独り言|嘆く|危ぶむ|熱中)/.test(w)) return 2;
      return 3;

    case 'u8': // ['疑問・接続', '比較と程度', '原因と結果', '条件と抽象語']
      if (/(どこ|だれ|誰|なぜ|どう|どれ|いくら|しかし|だが|けれど|でも|だから|したがって|ゆえに|もし|例えば|そして|さらに|また|または|あるいは|もしくは|ただし|つまり|すなわち|なぜなら|ないし|について|によると|一体)/.test(w)) return 0;
      if (/(同じ|同一|違う|異な|相違|別|比較|対比|コントラスト|反対|逆|大きい|小さい|多い|少ない|速い|早い|遅い|新しい|古い|非常|大変|かなり|ずいぶん|少し|ほとんど|あまり|極端|比較的|極めて|もっと|まあまあ|程度|以上|以下|以外|以内|倍|半|ずつ)/.test(w)) return 1;
      if (/(原因|要因|きっかけ|結果|帰結|理由|目的|影響|反響|変化|関係|間柄|現象|対象|方法|手段|順序|順番|基準|標準|傾向|特徴|共通|中心|全体|部分)/.test(w)) return 2;
      return 3;

    case 'u9': // ['情報保障・支援', '体調と医療', '防災と安全', '体と暮らし']
      if (/(助けて|待って|もう一度|ゆっくり|手話|筆談|字幕|通訳|点字|車椅子|バリアフリー|支援|支える|介護|福祉|連絡|電話|スマホ|予約|住所|保険|保護)/.test(w)) return 0;
      if (/(病院|医院|診療|医者|医師|歯医者|看護師|薬|薬局|注射|手術|入院|退院|病気|風邪|熱|発熱|咳|痛|頭痛|腹痛|怪我|傷|火傷|健康|体調|症状|回復|予防|消毒|マスク|救急|栄養|ビタミン|睡眠|ダイエット)/.test(w)) return 1;
      if (/(地震|津波|火事|火災|洪水|噴火|災害|被災|避難|緊急|非常|警報|安全|危険|注意|事故|消防|警察|救助|救う|守る|防ぐ)/.test(w)) return 2;
      return 3;

    case 'u10': // ['社会・権利', '政治と制度', '環境と国際', '文化とメディア']
      if (/(社会|市民|国民|住民|人民|大衆|人口|高齢|少子|世代|平等|公平|人権|権利|権限|義務|責任|保証|多様性|共生|福祉|教育|公共|団体|組合|協力)/.test(w)) return 0;
      if (/(政治|政府|内閣|国会|議会|選挙|投票|採決|政党|大臣|首相|市長|知事|行政|政策|制度|権力|法律|規則|規律|ルール|治安|警備|検事|主義|支持)/.test(w)) return 1;
      if (/(国際|世界|国連|平和|戦争|戦|軍事|軍隊|武力|休戦|戦術|内乱|環境|温暖化|保護|リサイクル|エネルギー|資源|汚染|協定|進出)/.test(w)) return 2;
      return 3;

    case 'u11': // ['講義・発表', '議論と提案', '論文と分析', '思考と解決']
      if (/(大学|短大|大学院|学部|学科|講義|授業|ゼミ|演習|教授|入学|卒業|進学|単位|試験|テスト|受験|合格|成績|奨学金|留学|発表|プレゼン|報告|説明|解説|教育|指導|教える|学ぶ|勉強|宿題|出題|見学)/.test(w)) return 0;
      if (/(質問|回答|答え|議論|討論|会議|議長|意見|主張|提案|賛成|反対|批判|反論|説得|合意|協力|問題|課題|物議)/.test(w)) return 1;
      if (/(研究|学会|資料|書類|論文|レポート|原稿|原文|記録|メモ|日記|記事|文章|作文|書斎|筆記|テキスト|答案|要約|まとめ|引用|参考|文献|書物|翻訳|特集)/.test(w)) return 2;
      return 3;

    case 'u12': // ['市場と経済', '企業と経営', '契約と会計', 'キャリアと産業']
      if (/(経済|景気|市場|需要|供給|物価|インフレ|デフレ|貿易|輸出|輸入|流通|消費|販売|広告|宣伝|顧客|取引|独占|振興|ベストセラー)/.test(w)) return 0;
      if (/(企業|会社|本社|支店|経営|運営|管理|組織|人事|上司|部下|同僚|課長|部長|社長|会長|役員|業績|実績|営業|生産|製造|製法)/.test(w)) return 1;
      if (/(契約|交渉|商談|税金|予算|資金|投資|融資|借金|預金|口座|為替|会計|経理|利益|売上|収支|赤字|黒字|費用|コスト|請求|払戻|払い戻す|月賦|賞金|控除)/.test(w)) return 2;
      return 3;

    case 'u13': // ['仮説と実験', '統計と数理', '物理と化学', '証明と法則']
      if (/(仮説|実験|試薬|観察|観測|測定|計測|検証|実証|顕微鏡|科学)/.test(w)) return 0;
      if (/(データ|統計|確率|グラフ|数学|算数|代数|幾何|微積|微分|積分|整数|関数|方程式|変数|定数|行列|ベクトル|分散|相関|回帰|標本|分布|数値|比率|割合|係数|誤差|精度|角度|直角|内角|円弧|直径|半径|面積|体積|円周|次元)/.test(w)) return 1;
      if (/(物理|力学|重力|引力|遠心力|求心力|質量|速度|加速度|振動|波動|波長|共鳴|屈折|反射|電磁|量子|原子|分子|元素|水素|酸素|炭素|窒素|素粒子|化学|化合物|ポリマー|コロイド|酸化|還元|アルカリ|酸性|濃度|比重|圧力|熱量|ジュール|ニュートン|トルク|結晶|溶液|気体|液体|固体|湿度)/.test(w)) return 2;
      return 3;

    case 'u14': // ['情報とAI', '工学と装置', '建築と通信', '地球と宇宙']
      if (/(AI|人工知能|機械学習|アルゴリズム|モデル|コンピュータ|パソコン|ソフト|ハードウェア|アプリ|データ|プログラム|アイコン|ウィジェット|カーソル|アスキー|フロッピー|チャット|検索|デジタル|アナログ|暗号|セキュリティ|ファイアウォール|サーバー|クラウド|ウェブ|ウィンドウ|エディター|オンライン|インバーター|エムピースリー|拡張子|キャッシュ|プロトコル|バイナリ|コマンド|ソースコード|フレームワーク|ストレージ|キーボード|マウス|ファイル|フォルダ|ブラウ|メモリ|ディスク|コード|システム|端末|画面|電子メール|メール)/.test(w)) return 0;
      if (/(技術|工学|機械|装置|機器|器具|ロボット|エンジン|モーター|センサー|歯車|半導体|回路|電流|電圧|電気|電子|電池|停電|溶接|加工|レーザー|設計|開発)/.test(w)) return 1;
      if (/(建築|土木|建設|橋梁|鉄骨|構造物|ネットワーク|インターネット|通信|電波|衛星|周波数|光ファイバー|アース)/.test(w)) return 2;
      return 3;

    case 'u15': // ['哲学と倫理', '言語と文学', '歴史と思想', '芸術と宗教']
      if (/(哲学|倫理|道徳|思想|観念|理念|自我|美学|価値観|宿命)/.test(w)) return 0;
      if (/(言語|敬語|文法|語彙|形容詞|動詞|名詞|副詞|助詞|代名詞|主語|述語|目的語|シノニム|同義語|反意語|接頭辞|接尾辞|敬称|方言|送り仮名|音韻|発音|アクセント|表記|修辞|比喩|小説|文学|詩|俳句|短歌|随筆|物語|古典|評論|批評|脚本|敬具)/.test(w)) return 1;
      if (/(歴史|古代|中世|近代|現代|文明|遺産|伝統|民俗|神話|考古|人類学|郷愁)/.test(w)) return 2;
      return 3;

    case 'u16': // ['臨床と診断', '生命と遺伝', '神経と心理', '器官と免疫']
      if (/(臨床|診断|症候|疾患|合併症|感染症|伝染病|炎症|腫瘍|白血病|肺炎|肺結核|喘息|貧血|糖尿|高血圧|アレルギー|アトピー|湿疹|白内障|コレラ|チフス|ポリオ|ジストロフィー|カタル|下痢|嘔吐|昏睡|往診|打診|カルテ(?!ル)|麻酔|輸血|透析|移植|副作用|副反応|不整脈|心不全|脳卒中|脳炎)/.test(w)) return 0;
      if (/(細胞|遺伝|染色|ゲノム|培養|胎盤|受精|進化|生態|光合成|代謝|ホルモン|酵素|脱皮)/.test(w)) return 1;
      if (/(神経|大脳|小脳|脊髄|認知|心理|うつ病|鬱病|自閉症|認知症|統合失調|ノイローゼ|錯覚|臆病|記憶)/.test(w)) return 2;
      return 3;

    case 'u17': // ['憲法と司法', '国際と外交', '金融と財政', '契約と訴訟']
      if (/(憲法|民法|刑法|商法|行政法|条例|法令|判例|不文律|司法|立法|三権分立|判事|検察|弁護|死刑|懲役|罰金|執行猶予|時効|正当防衛|心神耗弱|刑事|独裁)/.test(w)) return 0;
      if (/(国際|主権|領土|外交|国交|大使|領事|条約|批准|制裁|亡命|難民|関税)/.test(w)) return 1;
      if (/(金融|財政|中央銀行|金利|利子|複利|元金|負債|公債|国債|社債|債券|株式|新株|配当|証券|投資信託|先物|スワップ|ヘッジ|終値|寡占|カルテル|物価指数|購買力|手形|税務署|財団法人|社団法人|控除|賞金)/.test(w)) return 2;
      return 3;

    case 'u18': // ['概念と理論枠組', '学術論文表現', '高度抽象語彙', '専門総仕上げ']
      if (/(概念|定義|構造|体系|枠組|本質|普遍|必然|規範|前提|命題|推論|演繹|帰納|原理|原則|規模|規約|規定|基準|主体|主題|象徴|相対|根底)/.test(w)) return 0;
      if (/(論文|考察|論考|示唆|言及|網羅|包括|厳密|妥当|見地|議題|視点|観点|文脈|経緯|帰結|背景|要因|創造|革新|確立|徹底|統合|収束|変容)/.test(w)) return 1;
      return (fallbackIdx % 2 === 0 ? 2 : 3);

    default:
      return (fallbackIdx % 4) as 0 | 1 | 2 | 3;
  }
}

function buildUnitNodes(bp: UnitBlueprint): { nodes: LessonNode[]; totalWords: number } {
  const unitSigns = SIGNS_BY_CATEGORY.get(bp.catKey) || [];
  const count = bp.lessonTitles.length;
  const nodes: LessonNode[] = [];
  const baseXp =
    bp.cefr === 'A1' ? 20
    : bp.cefr === 'A2' ? 25
    : bp.cefr === 'B1' ? 30
    : bp.cefr === 'B2' ? 35
    : bp.cefr === 'C1' ? 40
    : 50;

  // Group every sign in this unit into its semantically matching lesson bucket (0..3)
  const buckets: SignEntry[][] = Array.from({ length: count }, () => []);
  unitSigns.forEach((sign, idx) => {
    const slot = assignLessonSlot(bp.catKey, sign, idx) % count;
    buckets[slot].push(sign);
  });

  // Preserve pedagogical core order first, then prioritize natural 2+ char words over 1-char suffixes
  const origOrder = new Map<string, number>();
  unitSigns.forEach((s, idx) => origOrder.set(s.id, idx));
  for (const b of buckets) {
    b.sort((a, b2) => {
      const ca = a.isCore ? 0 : 1;
      const cb = b2.isCore ? 0 : 1;
      if (ca !== cb) return ca - cb;
      if (ca === 0) return (origOrder.get(a.id) ?? 0) - (origOrder.get(b2.id) ?? 0);
      const aOneChar = a.word.length <= 1 ? 1 : 0;
      const bOneChar = b2.word.length <= 1 ? 1 : 0;
      if (aOneChar !== bOneChar) return aOneChar - bOneChar;
      return (origOrder.get(a.id) ?? 0) - (origOrder.get(b2.id) ?? 0);
    });
  }

  // Ensure no lesson bucket has fewer than 4 distinct signs (rebalance from largest bucket only if needed)
  for (let i = 0; i < count; i++) {
    while (buckets[i].length < 4) {
      let donor = -1;
      let maxLen = 4;
      for (let j = 0; j < count; j++) {
        if (j !== i && buckets[j].length > maxLen) {
          maxLen = buckets[j].length;
          donor = j;
        }
      }
      if (donor === -1) break;
      const moved = buckets[donor].pop();
      if (moved) buckets[i].push(moved);
    }
  }

  const unitGestureSign = unitSigns.find((s) => Boolean(s.localGestureId));

  for (let i = 0; i < count; i++) {
    const slice = buckets[i];
    if (slice.length === 0) continue;

    const isPracticeSlot = i === count - 1 && Boolean(unitGestureSign);
    const sliceIds = slice.map((s) => s.id);

    nodes.push({
      id: `${bp.id}-l${i + 1}`,
      unitId: bp.id,
      title: bp.lessonTitles[i],
      subtitle: `${slice.slice(0, 2).map((s) => s.word).join('・')} 他${Math.max(0, sliceIds.length - 2)}語`,
      kind: isPracticeSlot ? 'practice' : 'lesson',
      signIds: sliceIds,
      xpReward: baseXp,
    });

    if (i === 1) {
      nodes.push({
        id: `${bp.id}-chest`,
        unitId: bp.id,
        title: '宝箱',
        subtitle: `+${baseXp + 10} XP`,
        kind: 'chest',
        signIds: [],
        xpReward: baseXp + 10,
      });
    }
  }

  // Unit Boss Review (gates next unit!)
  nodes.push({
    id: `${bp.id}-boss`,
    unitId: bp.id,
    title: 'まとめ',
    subtitle: '学んだ語彙の総復習',
    kind: 'review',
    signIds: unitSigns.map((s) => s.id),
    xpReward: baseXp + 25,
  });

  return { nodes, totalWords: unitSigns.length };
}

export const CURRICULUM_UNITS: CurriculumUnit[] = UNIT_BLUEPRINTS.map((bp) => {
  const { nodes, totalWords } = buildUnitNodes(bp);
  return {
    id: bp.id,
    catKey: bp.catKey,
    number: bp.number,
    cefr: bp.cefr,
    title: bp.title,
    guideTip: bp.guideTip,
    accentColor: bp.accentColor,
    accentDark: bp.accentDark,
    softBg: bp.softBg,
    totalWords,
    nodes,
  };
});

export const ALL_NODES: LessonNode[] = CURRICULUM_UNITS.flatMap((u) => u.nodes);
const VALID_UNIT_IDS = new Set(CURRICULUM_UNITS.map((u) => u.id));
const VALID_NODE_IDS = new Set(ALL_NODES.map((n) => n.id));

export function getSignById(id: string): SignEntry | undefined {
  return SIGN_BY_ID.get(id);
}

export function getUnitSigns(unit: CurriculumUnit): SignEntry[] {
  return SIGNS_BY_CATEGORY.get(unit.catKey) || [];
}

export interface GamificationProfile {
  xp: number;
  todayXp: number;
  todayLessons: number;
  todayBestCombo: number;
  streakDays: number;
  lastActiveDate: string;
  hearts: number;
  maxHearts: number;
  completedNodeIds: string[];
  unlockedUnitIds: string[];
  claimedQuestIds: string[];
  masteredSignIds: string[];
}

const PROFILE_STORAGE_KEY = 'tewakotoba_duo_profile_v4';

function getTodayKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function getYesterdayKey(): string {
  const now = new Date(Date.now() - 86_400_000);
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function loadGamificationProfile(): GamificationProfile {
  const today = getTodayKey();
  const defaults: GamificationProfile = {
    xp: 0,
    todayXp: 0,
    todayLessons: 0,
    todayBestCombo: 0,
    streakDays: 0,
    lastActiveDate: '',
    hearts: 5,
    maxHearts: 5,
    completedNodeIds: [],
    unlockedUnitIds: ['unit-1'],
    claimedQuestIds: [],
    masteredSignIds: [],
  };

  try {
    const rawV4 = localStorage.getItem(PROFILE_STORAGE_KEY);
    const rawV3 = !rawV4 ? localStorage.getItem('tewakotoba_duo_profile_v3') : null;
    const raw = rawV4 || rawV3;
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<GamificationProfile> | null;
    if (!parsed || typeof parsed !== 'object') return defaults;

    const toStringArray = (val: unknown): string[] =>
      Array.isArray(val) ? val.filter((x): x is string => typeof x === 'string') : [];

    // Remap legacy v3 Unit 12 (C1 Science) -> v4 Unit 13 (C1 科学・数理・論理)
    const remapUnitId = (id: string) => (rawV3 && id === 'unit-12' ? 'unit-13' : id);
    const remapNodeId = (id: string) =>
      rawV3 && id.startsWith('unit-12-') ? `unit-13-${id.slice('unit-12-'.length)}` : id;

    const completedNodeIds = Array.from(
      new Set(toStringArray(parsed.completedNodeIds).map(remapNodeId).filter((id) => VALID_NODE_IDS.has(id)))
    );
    const unlockedUnitIds = Array.from(
      new Set([
        'unit-1',
        ...toStringArray(parsed.unlockedUnitIds).map(remapUnitId).filter((id) => VALID_UNIT_IDS.has(id)),
      ])
    );
    const claimedQuestIds = Array.from(new Set(toStringArray(parsed.claimedQuestIds)));
    const masteredSignIds = Array.from(
      new Set(toStringArray(parsed.masteredSignIds).filter((id) => SIGN_BY_ID.has(id)))
    );

    const maxHearts = typeof parsed.maxHearts === 'number' && parsed.maxHearts > 0 ? parsed.maxHearts : 5;
    const saved: GamificationProfile = {
      xp: typeof parsed.xp === 'number' && Number.isFinite(parsed.xp) ? Math.max(0, parsed.xp) : 0,
      todayXp: typeof parsed.todayXp === 'number' && Number.isFinite(parsed.todayXp) ? Math.max(0, parsed.todayXp) : 0,
      todayLessons: typeof parsed.todayLessons === 'number' && Number.isFinite(parsed.todayLessons) ? Math.max(0, parsed.todayLessons) : 0,
      todayBestCombo: typeof parsed.todayBestCombo === 'number' && Number.isFinite(parsed.todayBestCombo) ? Math.max(0, parsed.todayBestCombo) : 0,
      streakDays: typeof parsed.streakDays === 'number' && Number.isFinite(parsed.streakDays) ? Math.max(0, parsed.streakDays) : 0,
      lastActiveDate: typeof parsed.lastActiveDate === 'string' ? parsed.lastActiveDate : '',
      hearts: typeof parsed.hearts === 'number' && Number.isFinite(parsed.hearts) ? Math.max(1, Math.min(maxHearts, parsed.hearts)) : maxHearts,
      maxHearts,
      completedNodeIds,
      unlockedUnitIds,
      claimedQuestIds,
      masteredSignIds,
    };

    if (saved.lastActiveDate && saved.lastActiveDate !== today) {
      const yesterday = getYesterdayKey();
      saved.todayXp = 0;
      saved.todayLessons = 0;
      saved.todayBestCombo = 0;
      saved.claimedQuestIds = [];
      saved.hearts = saved.maxHearts;
      if (saved.lastActiveDate !== yesterday) {
        saved.streakDays = 0;
      }
    }
    if (rawV3) {
      saveGamificationProfile(saved);
    }
    return saved;
  } catch {
    return defaults;
  }
}

export function saveGamificationProfile(profile: GamificationProfile): void {
  try {
    localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // ignore
  }
}

export function createInitialGamificationProfile(): GamificationProfile {
  return {
    xp: 0,
    todayXp: 0,
    todayLessons: 0,
    todayBestCombo: 0,
    streakDays: 0,
    lastActiveDate: '',
    hearts: 5,
    maxHearts: 5,
    completedNodeIds: [],
    unlockedUnitIds: ['unit-1'],
    claimedQuestIds: [],
    masteredSignIds: [],
  };
}

export function resetGamificationProfile(): GamificationProfile {
  const fresh = createInitialGamificationProfile();
  try {
    localStorage.removeItem(PROFILE_STORAGE_KEY);
    localStorage.removeItem('tewakotoba_duo_profile_v3');
    localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(fresh));
  } catch {
    // ignore
  }
  return fresh;
}

export function isUnitCleared(unit: CurriculumUnit, profile: GamificationProfile): boolean {
  const lastNode = unit.nodes[unit.nodes.length - 1];
  return Boolean(lastNode && profile.completedNodeIds.includes(lastNode.id));
}

/**
 * STRICT UNIT GATE:
 * Unit 1 is always unlocked.
 * Unit N (N >= 2) requires clearing Unit N-1 OR passing Unit N's Jump-Ahead Exam.
 */
export function isUnitUnlocked(unitIndex: number, profile: GamificationProfile): boolean {
  if (unitIndex <= 0) return true;
  const unit = CURRICULUM_UNITS[unitIndex];
  const prevUnit = CURRICULUM_UNITS[unitIndex - 1];
  if (!unit || !prevUnit) return false;
  return isUnitCleared(prevUnit, profile) || profile.unlockedUnitIds.includes(unit.id);
}

export function isNodeUnlocked(node: LessonNode, profile: GamificationProfile): boolean {
  const unitIndex = CURRICULUM_UNITS.findIndex((u) => u.id === node.unitId);
  if (unitIndex === -1 || !isUnitUnlocked(unitIndex, profile)) return false;

  const unit = CURRICULUM_UNITS[unitIndex];
  const idxInUnit = unit.nodes.findIndex((n) => n.id === node.id);
  if (idxInUnit <= 0) return true;
  if (profile.completedNodeIds.includes(node.id)) return true;
  const prevNode = unit.nodes[idxInUnit - 1];
  return Boolean(prevNode && profile.completedNodeIds.includes(prevNode.id));
}

export function createJumpAheadExamNode(targetUnit: CurriculumUnit): LessonNode {
  const targetIdx = CURRICULUM_UNITS.findIndex((u) => u.id === targetUnit.id);
  const prevUnit = CURRICULUM_UNITS[Math.max(0, targetIdx - 1)];
  const prevSigns = getUnitSigns(prevUnit);

  // Pick 6 representative, visually distinct signs strictly from prevUnit (the unit being skipped)
  const prioritized = [
    ...prevSigns.filter((s) => s.isCore),
    ...prevSigns.filter((s) => !s.isCore),
  ];
  const examSigns: string[] = [];
  const seenSigs = new Set<string>();
  const seenWords = new Set<string>();

  for (const s of prioritized) {
    if (examSigns.length >= 6) break;
    const sig = getSignVisualSignature(s);
    if (seenSigs.has(sig) || seenWords.has(s.word)) continue;
    seenSigs.add(sig);
    seenWords.add(s.word);
    examSigns.push(s.id);
  }
  // Top up if a unit has < 6 distinct signatures (should not happen after diversification)
  for (const s of prioritized) {
    if (examSigns.length >= 6) break;
    if (examSigns.includes(s.id) || seenWords.has(s.word)) continue;
    seenWords.add(s.word);
    examSigns.push(s.id);
  }

  return {
    id: `jump-exam-${targetUnit.id}`,
    unitId: targetUnit.id,
    targetUnitId: targetUnit.id,
    title: `UNIT ${targetUnit.number} 飛び級試験`,
    subtitle: '2ミス以内で合格（3ミスで終了）',
    kind: 'jump-exam',
    signIds: examSigns,
    xpReward: 50,
  };
}

/**
 * Creates a targeted unmastered-vocabulary mastery drill for any unlocked unit,
 * enabling learners to systematically master all 7,000 words!
 */
export function createUnitVocabDrillNode(
  unit: CurriculumUnit,
  masteredSet: Set<string>
): LessonNode {
  const all = getUnitSigns(unit);
  const unmastered = all.filter((s) => !masteredSet.has(s.id));
  const batch: string[] = [];
  const seenSigs = new Set<string>();
  const seenWords = new Set<string>();

  if (unmastered.length > 0) {
    for (const s of unmastered) {
      if (batch.length >= 4) break;
      const sig = getSignVisualSignature(s);
      if (seenSigs.has(sig) || seenWords.has(s.word)) continue;
      seenSigs.add(sig);
      seenWords.add(s.word);
      batch.push(s.id);
    }
    if (batch.length === 0) {
      batch.push(unmastered[0].id);
    }
  } else {
    const offset = Math.floor(Date.now() / 1000) % Math.max(1, all.length);
    for (let i = 0; i < all.length && batch.length < 4; i++) {
      const s = all[(offset + i) % all.length];
      const sig = getSignVisualSignature(s);
      if (seenSigs.has(sig) || seenWords.has(s.word)) continue;
      seenSigs.add(sig);
      seenWords.add(s.word);
      batch.push(s.id);
    }
  }

  return {
    id: `vocab-drill-${unit.id}-${Date.now()}`,
    unitId: unit.id,
    title: `UNIT ${unit.number} 語彙ドリル`,
    subtitle: unmastered.length > 0 ? `未習得 残り${unmastered.length}語` : '全語復習',
    kind: 'vocab-drill',
    signIds: batch,
    xpReward: 30,
  };
}

export function getLeagueInfo(xp: number): {
  name: string;
  color: string;
  bg: string;
  nextThreshold: number;
} {
  if (xp >= 5000) return { name: 'マスター', color: '#7C3AED', bg: '#F3EEFF', nextThreshold: 10000 };
  if (xp >= 2000) return { name: 'ダイヤモンド', color: '#1CB0F6', bg: '#E7F6FE', nextThreshold: 5000 };
  if (xp >= 1000) return { name: 'エメラルド', color: '#2A8C82', bg: '#E6F4F2', nextThreshold: 2000 };
  if (xp >= 450) return { name: 'ゴールド', color: '#D9822B', bg: '#FFF4E0', nextThreshold: 1000 };
  if (xp >= 150) return { name: 'シルバー', color: '#64748B', bg: '#F1F5F9', nextThreshold: 450 };
  return { name: 'ブロンズ', color: '#B45309', bg: '#FEF3C7', nextThreshold: 150 };
}

export function applyLessonCompletion(
  prev: GamificationProfile,
  opts: {
    nodeId: string;
    earnedXp: number;
    bestCombo: number;
    learnedSignIds: string[];
    heartsRemaining: number;
    unlockedUnitId?: string;
  }
): GamificationProfile {
  const today = getTodayKey();
  const yesterday = getYesterdayKey();

  let nextStreak = prev.streakDays;
  if (prev.lastActiveDate !== today) {
    nextStreak = prev.lastActiveDate === yesterday ? prev.streakDays + 1 : 1;
  } else if (nextStreak === 0) {
    nextStreak = 1;
  }

  const isJumpExam = Boolean(opts.unlockedUnitId);
  const isVocabDrill = opts.nodeId.startsWith('vocab-drill-');
  const completedNodeIds =
    !isJumpExam && !isVocabDrill && !prev.completedNodeIds.includes(opts.nodeId)
      ? [...prev.completedNodeIds, opts.nodeId]
      : prev.completedNodeIds;

  const unlockedUnitIds =
    opts.unlockedUnitId && !prev.unlockedUnitIds.includes(opts.unlockedUnitId)
      ? [...prev.unlockedUnitIds, opts.unlockedUnitId]
      : prev.unlockedUnitIds;

  const masteredSet = new Set([...prev.masteredSignIds, ...opts.learnedSignIds]);

  const next: GamificationProfile = {
    ...prev,
    xp: prev.xp + opts.earnedXp,
    todayXp: prev.todayXp + opts.earnedXp,
    todayLessons: prev.todayLessons + 1,
    todayBestCombo: Math.max(prev.todayBestCombo, opts.bestCombo),
    streakDays: nextStreak,
    lastActiveDate: today,
    hearts: isJumpExam
      ? prev.hearts
      : Math.max(1, Math.min(prev.maxHearts, opts.heartsRemaining)),
    completedNodeIds,
    unlockedUnitIds,
    masteredSignIds: Array.from(masteredSet),
  };
  saveGamificationProfile(next);
  return next;
}

export function claimChestReward(prev: GamificationProfile, node: LessonNode): GamificationProfile {
  if (prev.completedNodeIds.includes(node.id)) return prev;
  const today = getTodayKey();
  const yesterday = getYesterdayKey();
  let nextStreak = prev.streakDays;
  if (prev.lastActiveDate !== today) {
    nextStreak = prev.lastActiveDate === yesterday ? prev.streakDays + 1 : 1;
  } else if (nextStreak === 0) {
    nextStreak = 1;
  }
  const next: GamificationProfile = {
    ...prev,
    xp: prev.xp + node.xpReward,
    todayXp: prev.todayXp + node.xpReward,
    streakDays: nextStreak,
    lastActiveDate: today,
    completedNodeIds: [...prev.completedNodeIds, node.id],
  };
  saveGamificationProfile(next);
  return next;
}

export interface DailyQuest {
  id: string;
  title: string;
  current: number;
  target: number;
  rewardXp: number;
  emoji: string;
}

export function getDailyQuests(profile: GamificationProfile): DailyQuest[] {
  return [
    {
      id: 'q-xp-30',
      title: '30 XP 獲得',
      current: Math.min(30, profile.todayXp),
      target: 30,
      rewardXp: 15,
      emoji: '⚡',
    },
    {
      id: 'q-lesson-1',
      title: '1 レッスン完了',
      current: Math.min(1, profile.todayLessons),
      target: 1,
      rewardXp: 15,
      emoji: '🎯',
    },
    {
      id: 'q-combo-3',
      title: '3 連続正解',
      current: Math.min(3, profile.todayBestCombo),
      target: 3,
      rewardXp: 20,
      emoji: '🔥',
    },
  ];
}
