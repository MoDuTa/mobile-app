type Offer = {
  code: string;
  name: string;
  price: number;
  days?: number;
  minutes?: number;
  usage?: string;
};

export type Product = Omit<Offer, 'code'> & { id: string; tenant: string };

type Service = {
  id: string;
  city: string;
  name: string;
  area: string;
  source?: `https://${string}`;
} & (
  | { mode: 'pass'; offers: Offer[]; purchase: string; surcharge?: string }
  | { mode: 'free' | 'metered'; fare: string; purchase: string }
);

function passes(minutes: number, terms: [days: number, price: number][]): Offer[] {
  return terms.map(([days, price]) => ({
    code: String(days), name: days + '일권', price, days, minutes,
  }));
}

const seoulSingle: Offer[] = ([60, 120, 180] as const).map((minutes) => ({
  code: 'day-' + minutes, name: '일일권 · ' + minutes / 60 + '시간', price: minutes / 60 * 1000, days: 1, minutes,
}));

const seoulPeriod = (minutes: 60 | 120, terms: [number, number][]): Offer[] =>
  passes(minutes, terms).map((offer) => ({
    ...offer, code: offer.code + '-' + minutes, name: offer.name + ' · ' + minutes / 60 + '시간',
  }));

export const cityServices: Service[] = [
  {
    id: 'seoul', city: '서울특별시', name: '따릉이', area: '수도권',
    source: 'https://news.seoul.go.kr/traffic/archives/33719', mode: 'pass',
    purchase: '따릉이 앱 또는 홈페이지에서 이용권을 구매한 뒤 자전거의 QR을 스캔해요. 정기권은 회원 전용이에요.',
    surcharge: '이용권의 기본 시간을 넘기면 5분당 200원이 추가돼요.',
    offers: [
      ...seoulSingle,
      ...seoulPeriod(60, [[7, 3000], [30, 5000], [180, 15000], [365, 30000]]),
      ...seoulPeriod(120, [[7, 4000], [30, 7000], [180, 20000], [365, 40000]]),
    ],
  },
  {
    id: 'gyeongju', city: '경주시', name: '타실라', area: '경북',
    source: 'https://tasilla.gyeongju.go.kr/Tasilla/infomation.do', mode: 'pass',
    purchase: '타실라 앱 또는 홈페이지에서 이용권을 구매해요.',
    surcharge: '150분을 넘기면 30분당 500원이 추가돼요.',
    offers: passes(150, [[1, 1000], [7, 2500], [30, 5000], [180, 18000], [365, 30000]]),
  },
  {
    id: 'changwon', city: '창원시', name: '누비자', area: '경남',
    source: 'https://www.nubija.com/use/fee', mode: 'pass',
    purchase: '정기권은 회원제이고, 비회원은 1일 이용권을 선택할 수 있어요.',
    surcharge: '90분 초과 시 30분당 500원, 최대 1,500원이 추가돼요.',
    offers: passes(90, [[1, 1000], [7, 2000], [30, 4000], [180, 18000], [365, 30000]]),
  },
  {
    id: 'geochang', city: '거창군', name: '그린씽', area: '경남',
    source: 'https://www.greensing.kr/sub02/sub02_02.do', mode: 'pass',
    purchase: '정기권과 비회원 1일권을 운영해요. 만 15~24세 회원 무료 이용 조건은 공식 안내에서 확인하세요.',
    surcharge: '3시간을 넘기면 회원은 시간당 500원, 비회원은 1,000원이 추가돼요.',
    offers: passes(180, [[1, 1000], [30, 3000], [365, 20000]]),
  },
  {
    id: 'wonju', city: '원주시', name: 'e바퀴로', area: '강원',
    source: 'https://www.wonju.go.kr/bike/homepage/main.do', mode: 'pass',
    purchase: 'e바퀴로 앱에서 결제수단을 등록한 뒤 기본 이용권을 구매해요.',
    surcharge: '15분을 넘기면 1분당 100원이 추가돼요.',
    offers: [{ code: 'basic', name: '기본 이용권', price: 1000, minutes: 15 }],
  },
  {
    id: 'boryeong', city: '보령시', name: '보령시 공공자전거', area: '충남 달려보령',
    source: 'https://bike.brcn.go.kr/Sub01/sub01_02.do', mode: 'free',
    fare: '기본 90분 무료',
    purchase: '달려보령 앱에 가입하고 첫 대여 때 결제 카드를 등록해요. 기본 시간을 넘기면 등록한 카드로 초과요금이 청구돼요.',
  },
  {
    id: 'naepo', city: '홍성군·예산군', name: '내포씽', area: '충남 내포신도시',
    source: 'https://naepossing.com/', mode: 'free',
    fare: '무료 이용 구간 제공',
    purchase: '내포씽 앱으로 대여해요. 무료 시간과 초과요금은 반납 장소에 따라 달라질 수 있어요.',
  },
  {
    id: 'jeonju', city: '전주시', name: '전주 꽃싱이', area: '전북',
    source: 'https://hanok.jeonju.go.kr/contents/question', mode: 'pass',
    purchase: '운영시간에 유인 대여소에서 1회 이용료를 내고 빌려요. 전기자전거 등 일부 기종에는 추가요금이 있어요.',
    offers: [{ code: 'visit', name: '일반 자전거 1회 대여', price: 1000, usage: '당일 운영시간 내' }],
  },
  {
    id: 'gimhae', city: '김해시', name: '타고가야', area: '경남',
    source: 'https://play.google.com/store/apps/details?id=com.co.tagogaya', mode: 'metered',
    fare: '30분 500원 · 이후 10분당 200원',
    purchase: '타고가야 앱에서 대여하고 이용 시간에 따라 요금을 결제해요.',
  },
  {
    id: 'haman', city: '함안군', name: '함안군 아라씽씽', area: '경남',
    source: 'https://play.google.com/store/apps/details?id=com.vitasoft.hamanbike', mode: 'metered',
    fare: '이용량에 따라 결제',
    purchase: '아라씽씽 앱에서 QR로 대여하고 이용량에 따라 결제해요. 적용 요금은 운영 앱에서 확인하세요.',
  },
  {
    id: 'gongju', city: '공주시', name: '백제씽씽 공주', area: '충남',
    source: 'https://www.gongju.go.kr/cmm/fms/FileDown.do?atchFileId=FILE_000000120956Bd1&fileSn=0', mode: 'free',
    fare: '무료 대여',
    purchase: '백제씽씽 공주에 등록된 대여 장소를 이용해요.',
  },
  {
    id: 'buyeo', city: '부여군', name: '백제씽씽 부여', area: '충남',
    source: 'https://play.google.com/store/apps/details?id=kr.go.baekje.bike.buyeo', mode: 'free',
    fare: '무료 대여',
    purchase: '백제씽씽 부여 앱으로 궁남지, 부소산성, 정림사지 등의 대여소를 이용할 수 있어요.',
  },
  {
    id: 'xingxing', city: '여러 지역', name: '씽씽', area: '민간 공유 모빌리티',
    source: 'https://www.xingxingmobility.com/riding', mode: 'metered',
    fare: '지역·기기에 따라 요금이 달라요',
    purchase: '민간 운영 서비스예요. 이용 지역과 기기별 요금은 씽씽 앱에서 확인하세요.',
  },
  {
    id: 'yeosu', city: '여수시', name: '여수랑', area: '전남',
    source: 'https://play.google.com/store/apps/details?id=kr.go.yeosurang.android.user', mode: 'pass',
    purchase: '여수랑 이용권을 먼저 구매하고 대여카드를 등록해요.',
    surcharge: '2시간을 넘기면 30분당 500원이 추가돼요.',
    offers: passes(120, [[1, 1000], [30, 5000], [180, 18000], [365, 30000]]),
  },
  {
    id: 'gijang', city: '기장군', name: '타반나', area: '부산',
    source: 'https://gijang.go.kr/gijangbike/main.do', mode: 'pass',
    purchase: '타반나 앱에서 회원 가입 후 이용권을 구매하고 QR로 대여해요.',
    surcharge: '2시간을 넘기면 30분당 500원이 추가돼요.',
    offers: passes(120, [[1, 1000], [30, 5000], [180, 10000], [365, 20000]]),
  },
  {
    id: 'suncheon', city: '순천시', name: '온누리', area: '전남 순천시 공영자전거',
    source: 'https://bike.suncheon.go.kr/main.do', mode: 'free',
    fare: '기본 3시간 무료',
    purchase: '순천 온누리 앱에서 대여해요. 기본 시간과 초과요금은 현재 운영 약관을 기준으로 확인하세요.',
  },
  {
    id: 'sejong', city: '세종특별자치시', name: '어울링', area: '충청권',
    source: 'https://www.sctc.kr/www/conts/view.do?mnucd=183', mode: 'pass',
    purchase: '어울링 앱에서 일일권이나 정기권을 구매한 뒤 QR로 대여해요.',
    surcharge: '90분을 넘기면 30분당 일일권은 1,000원, 정기권은 500원이 추가돼요.',
    offers: passes(90, [[1, 1000], [7, 2500], [30, 5000], [180, 20000], [365, 30000]]),
  },
  {
    id: 'daejeon', city: '대전광역시', name: '타슈', area: '충청권',
    source: 'https://www.tashu.or.kr/main.do', mode: 'free',
    fare: '기본 1시간 무료',
    purchase: '타슈 앱으로 대여해요. 기본 시간 안에 반납하면 무료이고, 초과 시 30분당 500원이 추가돼요.',
  },
  {
    id: 'demo', city: '한빛시', name: '모두타 QR 체험', area: '가상 지역',
    mode: 'pass',
    purchase: '체험 이용권을 구매한 뒤 한빛시 예시 자전거를 대여할 수 있어요.',
    offers: [
      { code: 'day', name: '1일 이용권', price: 1000, days: 1, minutes: 60 },
      { code: 'week', name: '7일 이용권', price: 3000, days: 7, minutes: 60 },
      { code: 'month', name: '30일 이용권', price: 5000, days: 30, minutes: 60 },
    ],
  },
];

export const products: Product[] = cityServices.flatMap((service) => service.mode === 'pass'
  ? service.offers.map(({ code, ...offer }) => ({
    ...offer, id: service.id === 'demo' ? code : service.id + '-' + code, tenant: service.id,
  }))
  : []);

export function cityServiceFor(id?: string) {
  return cityServices.find((service) => service.id === id);
}

export function productFor(id?: string) {
  return products.find((product) => product.id === id);
}

export function productUsage(product: Product) {
  return product.minutes ? '1회 ' + product.minutes + '분' : product.usage;
}