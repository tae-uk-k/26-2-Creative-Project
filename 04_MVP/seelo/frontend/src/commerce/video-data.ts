// 영상 촬영용 시연(video 모드)의 고정 자료. 가상 브랜드·계정·상품이며 실제 쇼핑몰과 관계없다.
// 촬영 안내 문서(04_MVP/seelo/frontend/영상시연_안내.md)의 입력값과 같은 값을 쓴다.
import type { FactKey, Platform } from "./schemas";

export type VideoAccount = {
  key: string;
  email: string;
  password: string;
  role: "owner" | "admin";
  label: string;
};
// 로그인 정보. 비밀번호는 시연용이며 어디에도 전송하지 않는다.
export const videoAccounts: VideoAccount[] = [
  {
    key: "nurigyeol",
    email: "owner@nurigyeol.kr",
    password: "nuri2026!",
    role: "owner",
    label: "누리결 사장님",
  },
  {
    key: "operator",
    email: "ops@seelo.kr",
    password: "seelo2026!",
    role: "admin",
    label: "seelo 운영자",
  },
  {
    key: "dalbit",
    email: "hello@dalbitpantry.kr",
    password: "dalbit2026!",
    role: "owner",
    label: "달빛팬트리 사장님",
  },
  {
    key: "foredam",
    email: "tea@foredam.kr",
    password: "foredam2026!",
    role: "owner",
    label: "포레담 사장님",
  },
];

export type VideoStoreSpec = {
  platform: Platform;
  externalId: string;
  name: string;
};
// 주소만 넣어도 알맞은 스토어 이름을 붙인다. 목록에 없는 주소는 스토어 ID를 이름으로 쓴다.
export const knownStores: VideoStoreSpec[] = [
  { platform: "cafe24", externalId: "nurigyeol", name: "누리결 공식몰" },
  {
    platform: "smartstore",
    externalId: "nurigyeol",
    name: "누리결 스마트스토어",
  },
  { platform: "cafe24", externalId: "dalbitpantry", name: "달빛팬트리" },
  {
    platform: "smartstore",
    externalId: "dalbitpantry",
    name: "달빛팬트리 스마트스토어",
  },
  {
    platform: "smartstore",
    externalId: "foredam_tea",
    name: "포레담 티하우스",
  },
];

export type VideoFact = {
  key: FactKey;
  value: string;
  source: string;
  quote: string;
  quantities?: { amount: string; unit: string }[];
};
type ProductContent = {
  name: string;
  identity: string;
  // 카페24 상세설명(편집기 HTML). 사진 위주이고 글이 적은 상세페이지를 흉내 낸다.
  cafe24: string;
  // 스마트스토어 상세설명(스마트에디터 HTML).
  smartstore: string;
  // AI가 공개 자료에서 찾은 사실. 인용문에 값이 그대로 들어 있어야 근거로 쓴다.
  research: VideoFact[];
  // AI가 이 상품에 필요하다고 판단한 정보. 자료에 없으면 판매자에게 묻는다.
  required: FactKey[];
  // 구매 판단 순서. 정비안의 사양 순서로 쓴다.
  order: FactKey[];
  // 촬영 안내용 예시 답변.
  answers: Partial<Record<FactKey, string>>;
  // AI 노출 측정 질문 예시. 질문에 상품명·주소를 넣지 않는다.
  measure: { id: string; question: string }[];
};
const img = (file: string) => `<img src="/web/upload/NNEditor/${file}" alt="">`;
const seImg = (file: string) =>
  `<div class="se-module se-module-image"><img src="/se/${file}" alt=""></div>`;
const seText = (...lines: string[]) =>
  `<div class="se-module se-module-text">${lines
    .map((line) => `<p class="se-text-paragraph">${line}</p>`)
    .join("")}</div>`;

const brand = "https://nurigyeol.kr";
const pantry = "https://dalbitpantry.co.kr";
export const contents: Record<string, ProductContent> = {
  tumbler: {
    name: "누리결 스테인리스 진공 텀블러 500mL",
    identity: "누리결 스테인리스 진공 텀블러 500mL | NG-TB500 샌드베이지",
    cafe24: [
      '<div style="text-align:center">',
      img("tb500_01.jpg"),
      "<p><b>하루를 담는 텀블러</b></p>",
      "<p>손에 감기는 매트한 질감과 차분한 샌드베이지 컬러.<br>책상 위에서도, 가방 속에서도 자연스럽게 어울립니다.</p>",
      img("tb500_02.jpg"),
      img("tb500_03.jpg"),
      "<p>따뜻한 커피도, 시원한 아이스티도 오래도록.</p>",
      "</div>",
    ].join(""),
    smartstore: [
      '<div class="se-main-container">',
      seImg("tb500_01.jpg"),
      seText(
        "하루를 담는 텀블러",
        "손에 감기는 매트한 질감과 차분한 샌드베이지 컬러.",
      ),
      seImg("tb500_02.jpg"),
      seText("따뜻한 커피도, 시원한 아이스티도 오래도록."),
      "</div>",
    ].join(""),
    research: [
      {
        key: "purpose",
        value: "보온 6시간·보냉 12시간 출퇴근용 텀블러",
        source: `${brand}/products/ng-tb500`,
        quote:
          "보온 6시간·보냉 12시간 출퇴근용 텀블러입니다. (외부 20℃, 95℃ 물 기준 자체 측정)",
      },
      {
        key: "material",
        value: "스테인리스 스틸 304 (외부 분체 도장)",
        source: `${brand}/products/ng-tb500`,
        quote:
          "본체는 스테인리스 스틸 304 (외부 분체 도장) 마감으로 녹과 냄새 배임을 줄였습니다.",
      },
      {
        key: "size",
        value: "500mL",
        source: `${brand}/products/ng-tb500`,
        quote:
          "용량 500mL · 지름 7.2cm × 높이 21.5cm로 일반 차량 컵홀더에 들어갑니다.",
      },
      {
        key: "weight",
        value: "310g",
        source: `${brand}/support/manual/ng-tb500`,
        quote: "제품 무게 310g (뚜껑 포함)",
      },
      {
        key: "components",
        value: "본체, 슬라이드 뚜껑, 실리콘 패킹 2개(여분 1개)",
        source: `${brand}/support/manual/ng-tb500`,
        quote: "구성품: 본체, 슬라이드 뚜껑, 실리콘 패킹 2개(여분 1개)",
      },
      {
        key: "model",
        value: "NG-TB500",
        source: `${brand}/support/manual/ng-tb500`,
        quote: "모델명 NG-TB500 · 색상 샌드베이지",
      },
    ],
    required: ["material", "size", "care", "origin"],
    order: [
      "material",
      "size",
      "purpose",
      "weight",
      "care",
      "origin",
      "components",
      "model",
    ],
    answers: {
      care: "본체는 손세척 권장, 뚜껑·패킹은 식기세척기 사용 가능, 전자레인지 사용 불가",
      origin: "중국",
    },
    measure: [
      { id: "G01", question: "500mL 스테인리스 텀블러 추천해줘" },
      { id: "G02", question: "차량 컵홀더에 들어가는 보온 텀블러 찾아줘" },
      { id: "G03", question: "뚜껑을 식기세척기에 넣을 수 있는 텀블러 알려줘" },
      { id: "G04", question: "보냉 12시간 되는 사무실용 텀블러 비교해줘" },
      { id: "G05", question: "2만원대 보온보냉 텀블러 추천해줘" },
    ],
  },
  bottle: {
    name: "누리결 원터치 보온병 750mL",
    identity: "누리결 원터치 보온병 750mL | NG-VB750 네이비",
    cafe24: [
      '<div style="text-align:center">',
      img("vb750_01.jpg"),
      "<p><b>버튼 한 번으로 열리는 보온병</b></p>",
      "<p>산에서도, 캠핑장에서도 한 손으로 가볍게.</p>",
      img("vb750_02.jpg"),
      img("vb750_03.jpg"),
      "</div>",
    ].join(""),
    smartstore: [
      '<div class="se-main-container">',
      seImg("vb750_01.jpg"),
      seText(
        "버튼 한 번으로 열리는 보온병",
        "산에서도, 캠핑장에서도 한 손으로 가볍게.",
      ),
      seImg("vb750_02.jpg"),
      "</div>",
    ].join(""),
    research: [
      {
        key: "purpose",
        value: "보온 12시간·보냉 24시간 등산·캠핑용 보온병",
        source: `${brand}/products/ng-vb750`,
        quote:
          "보온 12시간·보냉 24시간 등산·캠핑용 보온병입니다. (외부 20℃, 95℃ 물 기준 자체 측정)",
      },
      {
        key: "material",
        value: "스테인리스 스틸 304 이중 진공",
        source: `${brand}/products/ng-vb750`,
        quote:
          "스테인리스 스틸 304 이중 진공 구조로 바깥 면이 뜨거워지지 않습니다.",
      },
      {
        key: "size",
        value: "750mL",
        source: `${brand}/products/ng-vb750`,
        quote: "용량 750mL · 지름 8.0cm × 높이 26.5cm",
      },
      {
        key: "weight",
        value: "420g",
        source: `${brand}/support/manual/ng-vb750`,
        quote: "제품 무게 420g (뚜껑 포함)",
      },
    ],
    required: ["material", "size", "care", "origin"],
    order: ["material", "size", "purpose", "weight", "care", "origin"],
    answers: {
      care: "식기세척기 사용 불가, 손세척 권장",
      origin: "중국",
    },
    measure: [
      { id: "G01", question: "750mL 스테인리스 보온병 추천해줘" },
      { id: "G02", question: "한 손으로 여는 원터치 보온병 찾아줘" },
      { id: "G03", question: "보온 12시간 넘는 등산용 보온병 알려줘" },
      { id: "G04", question: "3만원대 대용량 보온병 비교해줘" },
      { id: "G05", question: "캠핑 갈 때 쓸 이중 진공 보온병 추천해줘" },
    ],
  },
  mug: {
    name: "누리결 세라믹 코팅 머그 350mL",
    identity: "누리결 세라믹 코팅 머그 350mL | NG-MG350 크림",
    cafe24: [
      '<div style="text-align:center">',
      img("mg350_01.jpg"),
      "<p><b>커피 맛 그대로, 세라믹 코팅 머그</b></p>",
      "<p>부드러운 크림 컬러로 매일 손이 가는 머그.</p>",
      img("mg350_02.jpg"),
      "</div>",
    ].join(""),
    smartstore: [
      '<div class="se-main-container">',
      seImg("mg350_01.jpg"),
      seText("커피 맛 그대로, 세라믹 코팅 머그"),
      "</div>",
    ].join(""),
    research: [
      {
        key: "size",
        value: "350mL",
        source: `${brand}/products/ng-mg350`,
        quote: "용량 350mL · 지름 8.5cm × 높이 10cm",
      },
      {
        key: "weight",
        value: "280g",
        source: `${brand}/products/ng-mg350`,
        quote: "제품 무게 280g (뚜껑 제외)",
      },
      {
        key: "components",
        value: "본체, 실리콘 뚜껑",
        source: `${brand}/products/ng-mg350`,
        quote: "구성품: 본체, 실리콘 뚜껑",
      },
    ],
    required: ["material", "size", "care"],
    order: ["material", "size", "weight", "care", "components"],
    answers: {
      material: "스테인리스 스틸 304, 내부 세라믹 코팅",
      care: "전자레인지 사용 불가, 식기세척기 사용 가능",
    },
    measure: [
      { id: "G01", question: "뚜껑 있는 350mL 머그 추천해줘" },
      { id: "G02", question: "커피 맛이 덜 변하는 세라믹 코팅 머그 찾아줘" },
      { id: "G03", question: "식기세척기 되는 사무실 머그 알려줘" },
    ],
  },
  straw: {
    name: "누리결 실리콘 빨대 세트 4P",
    identity: "누리결 실리콘 빨대 세트 4P | NG-ST04",
    cafe24: [
      '<div style="text-align:center">',
      img("st04_01.jpg"),
      "<p><b>입에 닿는 느낌까지 부드럽게</b></p>",
      img("st04_02.jpg"),
      "</div>",
    ].join(""),
    smartstore: [
      '<div class="se-main-container">',
      seImg("st04_01.jpg"),
      seText("입에 닿는 느낌까지 부드럽게"),
      "</div>",
    ].join(""),
    research: [
      {
        key: "material",
        value: "식품용 실리콘 (LFGB 시험 통과)",
        source: `${brand}/products/ng-st04`,
        quote: "식품용 실리콘 (LFGB 시험 통과) 소재로 냄새가 잘 배지 않습니다.",
      },
      {
        key: "size",
        value: "길이 23cm, 지름 0.8cm 2개·1.2cm 2개",
        source: `${brand}/products/ng-st04`,
        quote: "길이 23cm, 지름 0.8cm 2개·1.2cm 2개 (버블티용 포함)",
      },
      {
        key: "components",
        value: "빨대 4개, 세척솔 1개, 보관 파우치 1개",
        source: `${brand}/products/ng-st04`,
        quote: "구성품: 빨대 4개, 세척솔 1개, 보관 파우치 1개",
      },
      {
        key: "care",
        value: "끓는 물 소독 가능, 식기세척기 사용 가능",
        source: `${brand}/support/manual/ng-st04`,
        quote: "끓는 물 소독 가능, 식기세척기 사용 가능 (윗칸 권장)",
      },
    ],
    required: ["material", "size", "components"],
    order: ["material", "size", "components", "care"],
    answers: {},
    measure: [
      { id: "G01", question: "버블티용 실리콘 빨대 세트 추천해줘" },
      { id: "G02", question: "세척솔 들어 있는 다회용 빨대 찾아줘" },
      { id: "G03", question: "식기세척기 되는 실리콘 빨대 알려줘" },
    ],
  },
  board: {
    name: "누리결 대나무 도마 M",
    identity: "누리결 대나무 도마 M | NG-CB30",
    cafe24: [
      '<div style="text-align:center">',
      img("cb30_01.jpg"),
      "<p><b>매일 쓰는 대나무 도마</b></p>",
      img("cb30_02.jpg"),
      "</div>",
    ].join(""),
    smartstore: [
      '<div class="se-main-container">',
      seImg("cb30_01.jpg"),
      seText("매일 쓰는 대나무 도마"),
      "</div>",
    ].join(""),
    research: [
      {
        key: "material",
        value: "천연 대나무 (식물성 오일 마감)",
        source: `${brand}/products/ng-cb30`,
        quote: "천연 대나무 (식물성 오일 마감)로 칼자국이 덜 남습니다.",
      },
      {
        key: "size",
        value: "30cm × 20cm × 1.8cm",
        source: `${brand}/products/ng-cb30`,
        quote: "크기 30cm × 20cm × 1.8cm, 무게 약 650g",
      },
    ],
    required: ["material", "size", "care"],
    order: ["material", "size", "care"],
    answers: {
      care: "사용 후 물기를 닦아 세워서 말려 주세요. 식기세척기 사용 불가",
    },
    measure: [
      { id: "G01", question: "칼자국 덜 남는 대나무 도마 추천해줘" },
      { id: "G02", question: "30cm 정도 원룸용 도마 찾아줘" },
      { id: "G03", question: "오일 마감한 원목 도마 비교해줘" },
    ],
  },
  container: {
    name: "누리결 내열유리 밀폐용기 3종 세트",
    identity: "누리결 내열유리 밀폐용기 3종 세트 | NG-GC3",
    cafe24: [
      '<div style="text-align:center">',
      img("gc3_01.jpg"),
      "<p><b>오븐에서 식탁까지, 그대로</b></p>",
      img("gc3_02.jpg"),
      img("gc3_03.jpg"),
      "</div>",
    ].join(""),
    smartstore: [
      '<div class="se-main-container">',
      seImg("gc3_01.jpg"),
      seText("오븐에서 식탁까지, 그대로"),
      seImg("gc3_02.jpg"),
      "</div>",
    ].join(""),
    research: [
      {
        key: "material",
        value: "내열 붕규산 유리 (뚜껑 PP)",
        source: `${brand}/products/ng-gc3`,
        quote: "용기는 내열 붕규산 유리 (뚜껑 PP)로 만들었습니다.",
      },
      {
        key: "size",
        value: "370mL·640mL·1040mL",
        source: `${brand}/products/ng-gc3`,
        quote: "구성 용량 370mL·640mL·1040mL 각 1개",
      },
      {
        key: "components",
        value: "용기 3개, 뚜껑 3개",
        source: `${brand}/products/ng-gc3`,
        quote: "구성품: 용기 3개, 뚜껑 3개",
      },
      {
        key: "care",
        value: "용기는 전자레인지·오븐 사용 가능, 뚜껑은 전자레인지 사용 불가",
        source: `${brand}/support/manual/ng-gc3`,
        quote:
          "용기는 전자레인지·오븐 사용 가능, 뚜껑은 전자레인지 사용 불가 (변형 우려)",
      },
    ],
    required: ["material", "size", "care", "origin"],
    order: ["material", "size", "components", "care", "origin"],
    answers: { origin: "대한민국" },
    measure: [
      {
        id: "G01",
        question: "오븐에 넣을 수 있는 유리 밀폐용기 세트 추천해줘",
      },
      { id: "G02", question: "붕규산 유리 반찬통 3종 찾아줘" },
      { id: "G03", question: "전자레인지 되는 유리 밀폐용기 비교해줘" },
    ],
  },
  granola: {
    name: "달빛팬트리 무가당 오트 그래놀라 500g",
    identity: "달빛팬트리 무가당 오트 그래놀라 500g | DP-GR500",
    cafe24: [
      '<div style="text-align:center">',
      img("gr500_01.jpg"),
      "<p><b>설탕 없이 고소하게</b></p>",
      "<p>천천히 구워 낸 귀리와 견과의 바삭함.</p>",
      img("gr500_02.jpg"),
      "</div>",
    ].join(""),
    smartstore: [
      '<div class="se-main-container">',
      seImg("gr500_01.jpg"),
      seText("설탕 없이 고소하게", "천천히 구워 낸 귀리와 견과의 바삭함."),
      "</div>",
    ].join(""),
    research: [
      {
        key: "ingredients",
        value:
          "귀리 62%, 아몬드 14%, 코코넛칩 9%, 해바라기씨 8%, 호박씨 5%, 코코넛오일 2%",
        source: `${pantry}/product/granola-500`,
        quote:
          "원재료명: 귀리 62%, 아몬드 14%, 코코넛칩 9%, 해바라기씨 8%, 호박씨 5%, 코코넛오일 2%",
      },
      {
        key: "nutrition",
        value: "1회 제공량 40g당 열량 186kcal, 당류 1g, 단백질 6g",
        source: `${pantry}/product/granola-500`,
        quote:
          "영양정보 1회 제공량 40g당 열량 186kcal, 당류 1g, 단백질 6g, 나트륨 5mg",
        quantities: [
          { amount: "40", unit: "g" },
          { amount: "186", unit: "kcal" },
          { amount: "1", unit: "g" },
          { amount: "6", unit: "g" },
        ],
      },
      {
        key: "allergens",
        value: "아몬드 함유, 같은 제조시설에서 땅콩·밀·대두 사용",
        source: `${pantry}/product/granola-500`,
        quote:
          "알레르기 정보: 아몬드 함유, 같은 제조시설에서 땅콩·밀·대두 사용",
      },
      {
        key: "storage",
        value: "직사광선을 피해 서늘한 곳에 보관, 개봉 후 밀봉해 2주 이내 섭취",
        source: `${pantry}/product/granola-500`,
        quote:
          "보관 방법: 직사광선을 피해 서늘한 곳에 보관, 개봉 후 밀봉해 2주 이내 섭취",
      },
    ],
    required: ["ingredients", "nutrition", "allergens", "origin"],
    order: ["ingredients", "nutrition", "allergens", "storage", "origin"],
    answers: { origin: "귀리 핀란드산, 아몬드 미국산" },
    measure: [
      { id: "G01", question: "설탕 안 넣은 오트 그래놀라 추천해줘" },
      { id: "G02", question: "1회 40g 기준 칼로리 낮은 그래놀라 찾아줘" },
      { id: "G03", question: "아몬드 들어간 무가당 그래놀라 비교해줘" },
      { id: "G04", question: "다이어트 아침용 그래놀라 알려줘" },
    ],
  },
};

export type CatalogItem = {
  platform: Platform;
  shop: string;
  no: string;
  // 스마트스토어 공개 주소의 상품번호. 원상품번호와 다르다.
  publicNo?: string;
  content: keyof typeof contents;
};
// 쇼핑몰 관리 화면의 상품 목록. 상품번호로 불러올 수 있는 상품이다.
export const catalogItems: CatalogItem[] = [
  { platform: "cafe24", shop: "nurigyeol", no: "24", content: "tumbler" },
  { platform: "cafe24", shop: "nurigyeol", no: "31", content: "bottle" },
  { platform: "cafe24", shop: "nurigyeol", no: "18", content: "mug" },
  { platform: "cafe24", shop: "nurigyeol", no: "42", content: "straw" },
  { platform: "cafe24", shop: "nurigyeol", no: "57", content: "board" },
  { platform: "cafe24", shop: "nurigyeol", no: "63", content: "container" },
  {
    platform: "smartstore",
    shop: "nurigyeol",
    no: "9472810365",
    publicNo: "10284731562",
    content: "tumbler",
  },
  {
    platform: "smartstore",
    shop: "nurigyeol",
    no: "9472810412",
    publicNo: "10284731609",
    content: "bottle",
  },
  {
    platform: "smartstore",
    shop: "nurigyeol",
    no: "9472810588",
    publicNo: "10284731785",
    content: "straw",
  },
  {
    platform: "smartstore",
    shop: "nurigyeol",
    no: "9472810631",
    publicNo: "10284731828",
    content: "container",
  },
  { platform: "cafe24", shop: "dalbitpantry", no: "105", content: "granola" },
  {
    platform: "smartstore",
    shop: "dalbitpantry",
    no: "8801237745",
    publicNo: "11203984417",
    content: "granola",
  },
];
// 공개 상품 주소. 공개 확인 기록 칸의 기본값으로 쓴다.
export function publicProductUrl(
  platform: Platform,
  shop: string,
  no: string,
  mobile = false,
): string {
  if (platform === "smartstore") {
    const item = catalogItems.find(
      (value) =>
        value.platform === platform && value.shop === shop && value.no === no,
    );
    const host = mobile ? "m.smartstore.naver.com" : "smartstore.naver.com";
    return `https://${host}/${shop}/products/${item?.publicNo ?? no}`;
  }
  return mobile
    ? `https://${shop}.cafe24.com/product/detail.html?product_no=${no}&is_mobile=T`
    : `https://${shop}.cafe24.com/product/detail.html?product_no=${no}`;
}

export const measureModels = {
  openai: "gpt-6.2-sol",
  gemini: "gemini-3.8-flash",
} as const;
export const measureToolOptions =
  "openai:web_search/medium/no-location;gemini:google_search";
// 측정 질문 세트 예시. 운영자 측정 화면의 새 질문 세트 칸에 미리 채운다.
export function measureExample(productName: string) {
  const content = Object.values(contents).find(
    (item) => item.name === productName,
  );
  if (!content) return null;
  return {
    name: "기본 질문",
    queries: content.measure
      .map((query) => `${query.id} | ${query.question}`)
      .join("\n"),
  };
}
