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
// 누리결: 국산 꿀·즙·곡물 건강식품 브랜드(가상). 모두 일반식품이며 효능·인증·후기 문구는 넣지 않는다.
export const contents: Record<string, ProductContent> = {
  honey: {
    name: "누리결 아카시아 벌꿀 500g",
    identity: "누리결 아카시아 벌꿀 500g | NG-HN500",
    cafe24: [
      '<div style="text-align:center">',
      img("hn500_01.jpg"),
      "<p><b>봄 한철, 아카시아 꽃에서 온 꿀</b></p>",
      "<p>맑은 빛깔과 은은한 꽃향.<br>매일 아침 차 한 잔에 가볍게 더해 보세요.</p>",
      img("hn500_02.jpg"),
      img("hn500_03.jpg"),
      "<p>정성껏 채밀해 유리병에 담았습니다.</p>",
      "</div>",
    ].join(""),
    smartstore: [
      '<div class="se-main-container">',
      seImg("hn500_01.jpg"),
      seText("봄 한철, 아카시아 꽃에서 온 꿀", "맑은 빛깔과 은은한 꽃향."),
      seImg("hn500_02.jpg"),
      seText("매일 아침 차 한 잔에 가볍게 더해 보세요."),
      "</div>",
    ].join(""),
    research: [
      {
        key: "ingredients",
        value: "아카시아꿀 100%",
        source: `${brand}/products/ng-hn500`,
        quote: "원재료명: 아카시아꿀 100% (국산)",
      },
      {
        key: "origin",
        value: "국산 (경북 칠곡 양봉장)",
        source: `${brand}/products/ng-hn500`,
        quote: "원산지: 국산 (경북 칠곡 양봉장) · 2026년 5월 채밀",
      },
      {
        key: "nutrition",
        value: "1회 섭취량 20g당 열량 62kcal, 탄수화물 16g, 당류 16g",
        source: `${brand}/products/ng-hn500`,
        quote:
          "영양정보 1회 섭취량 20g당 열량 62kcal, 탄수화물 16g, 당류 16g, 나트륨 0mg",
        quantities: [
          { amount: "20", unit: "g" },
          { amount: "62", unit: "kcal" },
          { amount: "16", unit: "g" },
          { amount: "16", unit: "g" },
        ],
      },
      {
        key: "serving",
        value:
          "1회 1~2큰술(20g)을 물이나 차에 타서 섭취, 1세 미만 영아에게는 먹이지 마세요",
        source: `${brand}/support/faq/honey`,
        quote:
          "섭취 방법: 1회 1~2큰술(20g)을 물이나 차에 타서 섭취, 1세 미만 영아에게는 먹이지 마세요.",
        quantities: [{ amount: "20", unit: "g" }],
      },
      {
        key: "weight",
        value: "500g",
        source: `${brand}/products/ng-hn500`,
        quote: "내용량 500g · 유리병",
      },
      {
        key: "manufacturer",
        value: "누리결 농업회사법인",
        source: `${brand}/company`,
        quote: "제조·판매원: 누리결 농업회사법인 (경북 칠곡군)",
      },
    ],
    required: ["ingredients", "nutrition", "storage", "allergens", "origin"],
    order: [
      "ingredients",
      "origin",
      "nutrition",
      "serving",
      "storage",
      "allergens",
      "weight",
      "manufacturer",
    ],
    answers: {
      storage: "직사광선을 피해 실온 보관, 하얗게 굳으면 40℃ 이하 물에 중탕",
      allergens: "알레르기 유발 성분 없음",
    },
    measure: [
      { id: "G01", question: "국산 아카시아꿀 500g 추천해줘" },
      { id: "G02", question: "차에 타 먹기 좋은 벌꿀 찾아줘" },
      { id: "G03", question: "1만원대 선물용 꿀 비교해줘" },
      { id: "G04", question: "원재료 100% 아카시아꿀 알려줘" },
      { id: "G05", question: "유리병에 담긴 국산 꿀 추천해줘" },
    ],
  },
  doraji: {
    name: "누리결 국산 도라지배즙 100mL 30포",
    identity: "누리결 국산 도라지배즙 100mL 30포 | NG-DB30",
    cafe24: [
      '<div style="text-align:center">',
      img("db30_01.jpg"),
      "<p><b>배와 도라지를 그대로 달였어요</b></p>",
      "<p>물을 더하지 않고 착즙해<br>한 포씩 간편하게 담았습니다.</p>",
      img("db30_02.jpg"),
      img("db30_03.jpg"),
      "</div>",
    ].join(""),
    smartstore: [
      '<div class="se-main-container">',
      seImg("db30_01.jpg"),
      seText("배와 도라지를 그대로 달였어요", "한 포씩 간편하게 담았습니다."),
      seImg("db30_02.jpg"),
      "</div>",
    ].join(""),
    research: [
      {
        key: "ingredients",
        value: "배 75%, 도라지 20%, 대추 3%, 생강 2%",
        source: `${brand}/products/ng-db30`,
        quote: "원재료명: 배 75%, 도라지 20%, 대추 3%, 생강 2%",
      },
      {
        key: "nutrition",
        value: "1포(100mL)당 열량 48kcal, 당류 10g",
        source: `${brand}/products/ng-db30`,
        quote: "영양정보 1포(100mL)당 열량 48kcal, 당류 10g, 나트륨 10mg",
        quantities: [
          { amount: "100", unit: "mL" },
          { amount: "48", unit: "kcal" },
          { amount: "10", unit: "g" },
        ],
      },
      {
        key: "serving",
        value: "하루 1~2포, 그대로 마시거나 따뜻하게 데워서 섭취",
        source: `${brand}/products/ng-db30`,
        quote: "섭취 방법: 하루 1~2포, 그대로 마시거나 따뜻하게 데워서 섭취",
      },
      {
        key: "storage",
        value: "직사광선을 피해 실온 보관, 개봉 후 바로 섭취",
        source: `${brand}/support/faq/juice`,
        quote: "보관 방법: 직사광선을 피해 실온 보관, 개봉 후 바로 섭취",
      },
    ],
    required: [
      "ingredients",
      "nutrition",
      "serving",
      "allergens",
      "storage",
      "origin",
    ],
    order: [
      "ingredients",
      "origin",
      "nutrition",
      "serving",
      "storage",
      "allergens",
    ],
    answers: {
      allergens: "알레르기 유발 성분 없음",
      origin: "배·도라지·대추·생강 모두 국산",
    },
    measure: [
      { id: "G01", question: "국산 도라지배즙 30포 추천해줘" },
      { id: "G02", question: "물 안 넣은 배도라지즙 찾아줘" },
      { id: "G03", question: "따뜻하게 데워 먹는 배즙 비교해줘" },
      { id: "G04", question: "부모님 선물용 도라지즙 알려줘" },
      { id: "G05", question: "1포 100mL 배즙 추천해줘" },
    ],
  },
  seonsik: {
    name: "누리결 볶은 서리태 선식 1kg",
    identity: "누리결 볶은 서리태 선식 1kg | NG-SS1K",
    cafe24: [
      '<div style="text-align:center">',
      img("ss1k_01.jpg"),
      "<p><b>고소하게 볶은 한 잔의 아침</b></p>",
      "<p>곱게 갈아 잘 풀립니다.</p>",
      img("ss1k_02.jpg"),
      "</div>",
    ].join(""),
    smartstore: [
      '<div class="se-main-container">',
      seImg("ss1k_01.jpg"),
      seText("고소하게 볶은 한 잔의 아침", "곱게 갈아 잘 풀립니다."),
      "</div>",
    ].join(""),
    research: [
      {
        key: "nutrition",
        value: "1회 제공량 40g당 열량 160kcal, 단백질 8g",
        source: `${brand}/products/ng-ss1k`,
        quote: "영양정보 1회 제공량 40g당 열량 160kcal, 단백질 8g, 나트륨 5mg",
        quantities: [
          { amount: "40", unit: "g" },
          { amount: "160", unit: "kcal" },
          { amount: "8", unit: "g" },
        ],
      },
      {
        key: "serving",
        value: "40g을 우유나 물 200mL에 타서 섭취",
        source: `${brand}/products/ng-ss1k`,
        quote: "섭취 방법: 40g을 우유나 물 200mL에 타서 섭취",
        quantities: [
          { amount: "40", unit: "g" },
          { amount: "200", unit: "mL" },
        ],
      },
      {
        key: "storage",
        value: "직사광선을 피해 서늘한 곳에 보관, 개봉 후 밀봉",
        source: `${brand}/products/ng-ss1k`,
        quote: "보관 방법: 직사광선을 피해 서늘한 곳에 보관, 개봉 후 밀봉",
      },
    ],
    required: ["ingredients", "allergens", "nutrition", "storage"],
    order: ["ingredients", "nutrition", "serving", "storage", "allergens"],
    answers: {
      ingredients: "서리태 40%, 현미 30%, 찹쌀 20%, 검은깨 10% (모두 국산)",
      allergens: "대두 함유, 같은 제조시설에서 밀·땅콩 사용",
    },
    measure: [
      { id: "G01", question: "국산 서리태 선식 1kg 추천해줘" },
      { id: "G02", question: "아침 대용 검은콩 미숫가루 찾아줘" },
      { id: "G03", question: "우유에 타 먹는 볶은 곡물 가루 비교해줘" },
      { id: "G04", question: "단백질 많은 선식 알려줘" },
    ],
  },
  nuts: {
    name: "누리결 하루견과 25g 30봉",
    identity: "누리결 하루견과 25g 30봉 | NG-NT30",
    cafe24: [
      '<div style="text-align:center">',
      img("nt30_01.jpg"),
      "<p><b>하루 한 봉, 바삭하게</b></p>",
      img("nt30_02.jpg"),
      "</div>",
    ].join(""),
    smartstore: [
      '<div class="se-main-container">',
      seImg("nt30_01.jpg"),
      seText("하루 한 봉, 바삭하게"),
      "</div>",
    ].join(""),
    research: [
      {
        key: "ingredients",
        value:
          "호두 30%, 아몬드 28%, 캐슈너트 20%, 건크랜베리 12%, 해바라기씨 10%",
        source: `${brand}/products/ng-nt30`,
        quote:
          "원재료명: 호두 30%, 아몬드 28%, 캐슈너트 20%, 건크랜베리 12%, 해바라기씨 10%",
      },
      {
        key: "nutrition",
        value: "1봉(25g)당 열량 150kcal, 단백질 4g, 당류 3g",
        source: `${brand}/products/ng-nt30`,
        quote: "영양정보 1봉(25g)당 열량 150kcal, 단백질 4g, 당류 3g",
        quantities: [
          { amount: "25", unit: "g" },
          { amount: "150", unit: "kcal" },
          { amount: "4", unit: "g" },
          { amount: "3", unit: "g" },
        ],
      },
      {
        key: "allergens",
        value: "호두·아몬드·캐슈너트 함유, 같은 제조시설에서 땅콩·대두 사용",
        source: `${brand}/products/ng-nt30`,
        quote:
          "알레르기 정보: 호두·아몬드·캐슈너트 함유, 같은 제조시설에서 땅콩·대두 사용",
      },
      {
        key: "storage",
        value: "직사광선과 습기를 피해 서늘한 곳에 보관",
        source: `${brand}/products/ng-nt30`,
        quote: "보관 방법: 직사광선과 습기를 피해 서늘한 곳에 보관",
      },
      {
        key: "origin",
        value: "호두·아몬드 미국산, 캐슈너트 베트남산",
        source: `${brand}/products/ng-nt30`,
        quote:
          "원산지: 호두·아몬드 미국산, 캐슈너트 베트남산, 건크랜베리 미국산",
      },
    ],
    required: ["ingredients", "nutrition", "allergens", "storage", "origin"],
    order: ["ingredients", "nutrition", "allergens", "storage", "origin"],
    answers: {},
    measure: [
      { id: "G01", question: "하루 한 봉 견과류 30봉 추천해줘" },
      { id: "G02", question: "크랜베리 들어간 믹스넛 찾아줘" },
      { id: "G03", question: "25g 소포장 견과 비교해줘" },
    ],
  },
  oatmeal: {
    name: "누리결 유기농 압착 오트밀 1kg",
    identity: "누리결 유기농 압착 오트밀 1kg | NG-OT1K",
    cafe24: [
      '<div style="text-align:center">',
      img("ot1k_01.jpg"),
      "<p><b>2분이면 완성되는 아침</b></p>",
      img("ot1k_02.jpg"),
      "</div>",
    ].join(""),
    smartstore: [
      '<div class="se-main-container">',
      seImg("ot1k_01.jpg"),
      seText("2분이면 완성되는 아침"),
      "</div>",
    ].join(""),
    research: [
      {
        key: "ingredients",
        value: "유기농 귀리 100% (핀란드산)",
        source: `${brand}/products/ng-ot1k`,
        quote: "원재료명: 유기농 귀리 100% (핀란드산)",
      },
      {
        key: "nutrition",
        value: "1회 제공량 40g당 열량 150kcal, 식이섬유 4g, 단백질 5g",
        source: `${brand}/products/ng-ot1k`,
        quote:
          "영양정보 1회 제공량 40g당 열량 150kcal, 식이섬유 4g, 단백질 5g, 당류 0g",
        quantities: [
          { amount: "40", unit: "g" },
          { amount: "150", unit: "kcal" },
          { amount: "4", unit: "g" },
          { amount: "5", unit: "g" },
        ],
      },
      {
        key: "serving",
        value: "40g에 우유나 물 150mL를 붓고 전자레인지에 2분",
        source: `${brand}/support/recipe/oatmeal`,
        quote: "조리 방법: 40g에 우유나 물 150mL를 붓고 전자레인지에 2분",
        quantities: [
          { amount: "40", unit: "g" },
          { amount: "150", unit: "mL" },
        ],
      },
      {
        key: "storage",
        value: "개봉 후 밀봉해 서늘한 곳에 보관",
        source: `${brand}/products/ng-ot1k`,
        quote: "보관 방법: 개봉 후 밀봉해 서늘한 곳에 보관",
      },
    ],
    required: ["ingredients", "nutrition", "allergens", "storage"],
    order: ["ingredients", "nutrition", "serving", "storage", "allergens"],
    answers: { allergens: "같은 제조시설에서 밀·대두 사용" },
    measure: [
      { id: "G01", question: "유기농 오트밀 1kg 추천해줘" },
      { id: "G02", question: "전자레인지로 만드는 압착 귀리 찾아줘" },
      { id: "G03", question: "식이섬유 많은 아침 오트밀 비교해줘" },
    ],
  },
  cabbage: {
    name: "누리결 양배추 브로콜리즙 100mL 30포",
    identity: "누리결 양배추 브로콜리즙 100mL 30포 | NG-CB30",
    cafe24: [
      '<div style="text-align:center">',
      img("cb30_01.jpg"),
      "<p><b>매일 한 포, 채소를 마시는 습관</b></p>",
      img("cb30_02.jpg"),
      "</div>",
    ].join(""),
    smartstore: [
      '<div class="se-main-container">',
      seImg("cb30_01.jpg"),
      seText("매일 한 포, 채소를 마시는 습관"),
      "</div>",
    ].join(""),
    research: [
      {
        key: "ingredients",
        value: "양배추 80%, 브로콜리 15%, 사과 5%",
        source: `${brand}/products/ng-cb30`,
        quote: "원재료명: 양배추 80%, 브로콜리 15%, 사과 5%",
      },
      {
        key: "nutrition",
        value: "1포(100mL)당 열량 25kcal, 당류 4g",
        source: `${brand}/products/ng-cb30`,
        quote: "영양정보 1포(100mL)당 열량 25kcal, 당류 4g, 나트륨 20mg",
        quantities: [
          { amount: "100", unit: "mL" },
          { amount: "25", unit: "kcal" },
          { amount: "4", unit: "g" },
        ],
      },
      {
        key: "serving",
        value: "하루 1포, 흔들어서 그대로 섭취",
        source: `${brand}/products/ng-cb30`,
        quote: "섭취 방법: 하루 1포, 흔들어서 그대로 섭취",
      },
      {
        key: "storage",
        value: "직사광선을 피해 실온 보관, 개봉 후 바로 섭취",
        source: `${brand}/support/faq/juice`,
        quote: "보관 방법: 직사광선을 피해 실온 보관, 개봉 후 바로 섭취",
      },
    ],
    required: ["ingredients", "nutrition", "storage", "origin"],
    order: ["ingredients", "origin", "nutrition", "serving", "storage"],
    answers: { origin: "양배추·브로콜리 국산(제주), 사과 국산" },
    measure: [
      { id: "G01", question: "국산 양배추즙 30포 추천해줘" },
      { id: "G02", question: "브로콜리 들어간 양배추즙 찾아줘" },
      { id: "G03", question: "당류 낮은 채소즙 비교해줘" },
    ],
  },
  // 달빛팬트리: seelo를 이미 쓰고 있는 사장님(가상). 보고서·질문·반영 대기 상태를 미리 갖고 있다.
  nurungji: {
    name: "달빛팬트리 국산 현미 누룽지 500g",
    identity: "달빛팬트리 국산 현미 누룽지 500g | DP-NR500",
    cafe24: [
      '<div style="text-align:center">',
      img("nr500_01.jpg"),
      "<p><b>가마솥에 눌러 구운 고소함</b></p>",
      "<p>물만 부어 끓이면 따뜻한 한 그릇.</p>",
      img("nr500_02.jpg"),
      "</div>",
    ].join(""),
    smartstore: [
      '<div class="se-main-container">',
      seImg("nr500_01.jpg"),
      seText("가마솥에 눌러 구운 고소함", "물만 부어 끓이면 따뜻한 한 그릇."),
      "</div>",
    ].join(""),
    research: [
      {
        key: "ingredients",
        value: "현미 100% (국산)",
        source: `${pantry}/product/nurungji-500`,
        quote: "원재료명: 현미 100% (국산)",
      },
      {
        key: "nutrition",
        value: "1회 제공량 50g당 열량 185kcal, 탄수화물 40g",
        source: `${pantry}/product/nurungji-500`,
        quote:
          "영양정보 1회 제공량 50g당 열량 185kcal, 탄수화물 40g, 나트륨 0mg",
        quantities: [
          { amount: "50", unit: "g" },
          { amount: "185", unit: "kcal" },
          { amount: "40", unit: "g" },
        ],
      },
      {
        key: "serving",
        value: "50g에 물 400mL를 붓고 5분 끓여 섭취",
        source: `${pantry}/product/nurungji-500`,
        quote: "조리 방법: 50g에 물 400mL를 붓고 5분 끓여 섭취",
        quantities: [
          { amount: "50", unit: "g" },
          { amount: "400", unit: "mL" },
        ],
      },
      {
        key: "storage",
        value: "직사광선과 습기를 피해 서늘한 곳에 보관",
        source: `${pantry}/product/nurungji-500`,
        quote: "보관 방법: 직사광선과 습기를 피해 서늘한 곳에 보관",
      },
    ],
    required: ["ingredients", "nutrition", "allergens", "storage"],
    order: ["ingredients", "nutrition", "serving", "storage", "allergens"],
    answers: { allergens: "같은 제조시설에서 대두·밀 사용" },
    measure: [
      { id: "G01", question: "국산 현미 누룽지 500g 추천해줘" },
      { id: "G02", question: "물만 부어 끓이는 누룽지 찾아줘" },
      { id: "G03", question: "아침 대용 누룽지 비교해줘" },
      { id: "G04", question: "현미 100% 누룽지 알려줘" },
      { id: "G05", question: "캠핑용 누룽지 추천해줘" },
    ],
  },
  peanut: {
    name: "달빛팬트리 무가당 땅콩버터 340g",
    identity: "달빛팬트리 무가당 땅콩버터 340g | DP-PB340",
    cafe24: [
      '<div style="text-align:center">',
      img("pb340_01.jpg"),
      "<p><b>땅콩만 갈아 만든 버터</b></p>",
      img("pb340_02.jpg"),
      "</div>",
    ].join(""),
    smartstore: [
      '<div class="se-main-container">',
      seImg("pb340_01.jpg"),
      seText("땅콩만 갈아 만든 버터"),
      "</div>",
    ].join(""),
    research: [
      {
        key: "ingredients",
        value: "볶은 땅콩 100%",
        source: `${pantry}/product/peanut-340`,
        quote: "원재료명: 볶은 땅콩 100% (설탕·소금 무첨가)",
      },
      {
        key: "nutrition",
        value: "1회 제공량 15g당 열량 90kcal, 단백질 4g, 당류 1g",
        source: `${pantry}/product/peanut-340`,
        quote: "영양정보 1회 제공량 15g당 열량 90kcal, 단백질 4g, 당류 1g",
        quantities: [
          { amount: "15", unit: "g" },
          { amount: "90", unit: "kcal" },
          { amount: "4", unit: "g" },
          { amount: "1", unit: "g" },
        ],
      },
      {
        key: "allergens",
        value: "땅콩 함유, 같은 제조시설에서 대두·밀 사용",
        source: `${pantry}/product/peanut-340`,
        quote: "알레르기 정보: 땅콩 함유, 같은 제조시설에서 대두·밀 사용",
      },
    ],
    required: ["ingredients", "nutrition", "allergens", "storage", "origin"],
    order: ["ingredients", "origin", "nutrition", "storage", "allergens"],
    answers: {
      storage: "개봉 후 냉장 보관, 기름이 뜨면 저어서 섭취",
      origin: "땅콩 국산(전북 고창)",
    },
    measure: [
      { id: "G01", question: "설탕 안 넣은 땅콩버터 추천해줘" },
      { id: "G02", question: "땅콩 100% 땅콩버터 찾아줘" },
      { id: "G03", question: "국산 땅콩버터 비교해줘" },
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
  { platform: "cafe24", shop: "nurigyeol", no: "24", content: "honey" },
  { platform: "cafe24", shop: "nurigyeol", no: "31", content: "doraji" },
  { platform: "cafe24", shop: "nurigyeol", no: "18", content: "seonsik" },
  { platform: "cafe24", shop: "nurigyeol", no: "42", content: "nuts" },
  { platform: "cafe24", shop: "nurigyeol", no: "57", content: "oatmeal" },
  { platform: "cafe24", shop: "nurigyeol", no: "63", content: "cabbage" },
  {
    platform: "smartstore",
    shop: "nurigyeol",
    no: "9472810365",
    publicNo: "10284731562",
    content: "honey",
  },
  {
    platform: "smartstore",
    shop: "nurigyeol",
    no: "9472810412",
    publicNo: "10284731609",
    content: "doraji",
  },
  {
    platform: "smartstore",
    shop: "nurigyeol",
    no: "9472810588",
    publicNo: "10284731785",
    content: "nuts",
  },
  {
    platform: "smartstore",
    shop: "nurigyeol",
    no: "9472810631",
    publicNo: "10284731828",
    content: "cabbage",
  },
  { platform: "cafe24", shop: "dalbitpantry", no: "105", content: "granola" },
  { platform: "cafe24", shop: "dalbitpantry", no: "112", content: "nurungji" },
  { platform: "cafe24", shop: "dalbitpantry", no: "118", content: "peanut" },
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
