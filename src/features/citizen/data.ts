import type { MapCoordinate } from './map-camera';

export const tenants = [
  { id: 'demo', name: '한빛시', serviceName: '모두타 체험', rental: true, label: '체험 지역' },
  { id: 'seoul', name: '서울특별시', serviceName: '따릉이', rental: false, label: '조회 전용' },
  { id: 'daejeon', name: '대전광역시', serviceName: '타슈', rental: false, label: '조회 전용' },
  { id: 'sejong', name: '세종특별자치시', serviceName: '어울링', rental: false, label: '조회 전용' },
  { id: 'changwon', name: '창원시', serviceName: '누비자', rental: false, label: '조회 전용' },
  { id: 'gyeongju', name: '경주시', serviceName: '타실라', rental: false, label: '조회 전용' },
  { id: 'jeonju', name: '전주시', serviceName: '전주 꽃싱이', rental: false, label: '조회 전용' },
  { id: 'yeosu', name: '여수시', serviceName: '여수랑', rental: false, label: '조회 전용' },
  { id: 'suncheon', name: '순천시', serviceName: '온누리', rental: false, label: '조회 전용' },
  { id: 'gijang', name: '부산 기장군', serviceName: '타반나', rental: false, label: '조회 전용' },
  { id: 'gimhae', name: '김해시', serviceName: '타고가야', rental: false, label: '조회 전용' },
  { id: 'wonju', name: '원주시', serviceName: 'e바퀴로', rental: false, label: '조회 전용' },
  { id: 'boryeong', name: '보령시', serviceName: '달려보령', rental: false, label: '조회 전용' },
  { id: 'naepo', name: '홍성군·예산군', serviceName: '내포씽', rental: false, label: '조회 전용' },
  { id: 'gongju', name: '공주시', serviceName: '백제씽씽 공주', rental: false, label: '조회 전용' },
  { id: 'buyeo', name: '부여군', serviceName: '백제씽씽 부여', rental: false, label: '조회 전용' },
  { id: 'geochang', name: '거창군', serviceName: '그린씽', rental: false, label: '조회 전용' },
  { id: 'haman', name: '함안군', serviceName: '아라씽씽', rental: false, label: '조회 전용' },
] as const;

export type TenantId = (typeof tenants)[number]['id'];
export type Station = MapCoordinate & {
  id: string;
  tenant: TenantId;
  name: string;
  address: string;
  bikes: number | null;
  capacity?: number;
  stale?: boolean;
};

export const stations: Station[] = [
  // 한빛시 (QR 대여·반납 체험 지역 - 서울 생활권 시연용)
  { id: 'forest', tenant: 'demo', name: '숲길 입구', address: '한빛시 성수로 103', bikes: 2, capacity: 16, latitude: 37.645, longitude: 126.958 },
  { id: 'central', tenant: 'demo', name: '한빛 중앙공원', address: '한빛시 공원로 24', bikes: 16, capacity: 20, latitude: 37.5732, longitude: 126.9868 },
  { id: 'gallery', tenant: 'demo', name: '문화광장', address: '한빛시 문화로 19', bikes: 11, capacity: 16, latitude: 37.5525, longitude: 126.9027 },
  { id: 'river', tenant: 'demo', name: '물빛나루', address: '한빛시 강변로 89', bikes: null, capacity: 14, latitude: 37.5485, longitude: 127.1397 },
  { id: 'library', tenant: 'demo', name: '한빛 도서관', address: '한빛시 책길 8', bikes: 7, capacity: 14, latitude: 37.503, longitude: 126.9196, stale: true },
  { id: 'square', tenant: 'demo', name: '어울림광장', address: '한빛시 시민로 40', bikes: 0, capacity: 15, latitude: 37.4823, longitude: 127.0706 },

  // 서울특별시 따릉이 (36곳 - 시연용 주요 역세권·한강·도심 전역 분포)
  // 성동·광진·동대문
  { id: 'seoul-forest', tenant: 'seoul', name: '서울숲 입구', address: '서울 성동구 서울숲길 18', bikes: 17, capacity: 20, latitude: 37.544, longitude: 127.0385 },
  { id: 'seoul-station', tenant: 'seoul', name: '뚝섬역 2번출구', address: '서울 성동구 아차산로 18', bikes: 8, capacity: 16, latitude: 37.5476, longitude: 127.0473 },
  { id: 'seoul-seongsu', tenant: 'seoul', name: '성수역 3번출구', address: '서울 성동구 아차산로 100', bikes: 2, capacity: 18, latitude: 37.5446, longitude: 127.056 },
  { id: 'seoul-konkuk', tenant: 'seoul', name: '건대입구역 5번출구', address: '서울 광진구 능동로 110', bikes: 15, capacity: 20, latitude: 37.5404, longitude: 127.0692 },
  { id: 'seoul-wangsimni', tenant: 'seoul', name: '왕십리역 광장', address: '서울 성동구 왕십리광장로 17', bikes: 3, capacity: 16, latitude: 37.5612, longitude: 127.0375 },
  { id: 'seoul-ddp', tenant: 'seoul', name: '동대문 DDP 디자인거리', address: '서울 중구 을지로 281', bikes: 13, capacity: 18, latitude: 37.5668, longitude: 127.0095 },
  { id: 'seoul-childrens-park', tenant: 'seoul', name: '어린이대공원 정문', address: '서울 광진구 능동로 216', bikes: 18, capacity: 22, latitude: 37.5481, longitude: 127.0746 },

  // 종로·중구·용산
  { id: 'seoul-gwanghwamun', tenant: 'seoul', name: '광화문광장 세종대왕상', address: '서울 종로구 세종대로 172', bikes: 19, capacity: 24, latitude: 37.5724, longitude: 126.9769 },
  { id: 'seoul-cityhall', tenant: 'seoul', name: '시청역 1번출구', address: '서울 중구 세종대로 101', bikes: 2, capacity: 18, latitude: 37.5657, longitude: 126.9768 },
  { id: 'seoul-jonggak', tenant: 'seoul', name: '종각역 보신각 앞', address: '서울 종로구 종로 54', bikes: 12, capacity: 16, latitude: 37.5701, longitude: 126.983 },
  { id: 'seoul-myeongdong', tenant: 'seoul', name: '명동역 6번출구', address: '서울 중구 퇴계로 126', bikes: 1, capacity: 15, latitude: 37.5609, longitude: 126.9862 },
  { id: 'seoul-hyehwa', tenant: 'seoul', name: '혜화역 4번출구 대학로', address: '서울 종로구 대명길 3', bikes: 9, capacity: 16, latitude: 37.5823, longitude: 127.0018 },
  { id: 'seoul-seoulstn', tenant: 'seoul', name: '서울역 1번출구 광장', address: '서울 용산구 한강대로 405', bikes: 17, capacity: 22, latitude: 37.5547, longitude: 126.9707 },
  { id: 'seoul-itaewon', tenant: 'seoul', name: '이태원역 1번출구', address: '서울 용산구 이태원로 177', bikes: 2, capacity: 14, latitude: 37.5345, longitude: 126.9946 },
  { id: 'seoul-yongsan', tenant: 'seoul', name: '용산역 아이파크몰 앞', address: '서울 용산구 한강대로23길 55', bikes: 14, capacity: 20, latitude: 37.5298, longitude: 126.9648 },
  { id: 'seoul-ichon', tenant: 'seoul', name: '이촌 한강공원 입구', address: '서울 용산구 이촌로72길 62', bikes: 4, capacity: 16, latitude: 37.5179, longitude: 126.9702 },

  // 마포·서대문·영등포·강서
  { id: 'seoul-hongdae', tenant: 'seoul', name: '홍대입구역 9번출구', address: '서울 마포구 양화로 160', bikes: 20, capacity: 24, latitude: 37.5569, longitude: 126.9237 },
  { id: 'seoul-yeonnam', tenant: 'seoul', name: '연남동 경의선숲길', address: '서울 마포구 동교로 243', bikes: 3, capacity: 16, latitude: 37.5624, longitude: 126.9255 },
  { id: 'seoul-sinchon', tenant: 'seoul', name: '신촌역 2번출구', address: '서울 서대문구 연세로 12', bikes: 11, capacity: 18, latitude: 37.5551, longitude: 126.9368 },
  { id: 'seoul-gongdeok', tenant: 'seoul', name: '공덕역 5번출구', address: '서울 마포구 마포대로 92', bikes: 6, capacity: 16, latitude: 37.5432, longitude: 126.9515 },
  { id: 'seoul-mangwon', tenant: 'seoul', name: '망원 한강공원 입구', address: '서울 마포구 마포나루길 467', bikes: 16, capacity: 20, latitude: 37.5556, longitude: 126.895 },
  { id: 'seoul-yeouinaru', tenant: 'seoul', name: '여의나루역 2번출구', address: '서울 영등포구 여의동로 343', bikes: 23, capacity: 28, latitude: 37.5271, longitude: 126.9328 },
  { id: 'seoul-yeouido-park', tenant: 'seoul', name: '여의도공원 문화의마당', address: '서울 영등포구 여의공원로 68', bikes: 4, capacity: 18, latitude: 37.5256, longitude: 126.9219 },
  { id: 'seoul-yeongdeungpo', tenant: 'seoul', name: '영등포역 타임스퀘어 앞', address: '서울 영등포구 영중로 15', bikes: 2, capacity: 16, latitude: 37.5171, longitude: 126.9035 },
  { id: 'seoul-mokdong', tenant: 'seoul', name: '목동역 5번출구', address: '서울 양천구 오목로 245', bikes: 11, capacity: 16, latitude: 37.5261, longitude: 126.8643 },
  { id: 'seoul-magok', tenant: 'seoul', name: '마곡나루역 서울식물원', address: '서울 강서구 마곡동로 161', bikes: 14, capacity: 20, latitude: 37.5673, longitude: 126.8274 },

  // 강남·서초·송파·관악
  { id: 'seoul-gangnam', tenant: 'seoul', name: '강남역 11번출구', address: '서울 강남구 강남대로 396', bikes: 1, capacity: 22, latitude: 37.498, longitude: 127.0276 },
  { id: 'seoul-seolleung', tenant: 'seoul', name: '선릉역 1번출구', address: '서울 강남구 테헤란로 340', bikes: 15, capacity: 20, latitude: 37.5045, longitude: 127.049 },
  { id: 'seoul-coex', tenant: 'seoul', name: '삼성역 코엑스 동문', address: '서울 강남구 영동대로 513', bikes: 12, capacity: 20, latitude: 37.5091, longitude: 127.0626 },
  { id: 'seoul-apgujeong', tenant: 'seoul', name: '압구정로데오역 5번출구', address: '서울 강남구 압구정로 402', bikes: 3, capacity: 16, latitude: 37.5274, longitude: 127.0405 },
  { id: 'seoul-banpo', tenant: 'seoul', name: '반포 한강공원 세빛섬', address: '서울 서초구 올림픽대로 2085', bikes: 18, capacity: 22, latitude: 37.5117, longitude: 126.995 },
  { id: 'seoul-gyodae', tenant: 'seoul', name: '교대역 8번출구', address: '서울 서초구 서초대로 294', bikes: 7, capacity: 16, latitude: 37.4934, longitude: 127.0141 },
  { id: 'seoul-sadang', tenant: 'seoul', name: '사당역 10번출구', address: '서울 동작구 동작대로 1', bikes: 1, capacity: 16, latitude: 37.4765, longitude: 126.9816 },
  { id: 'seoul-jamsil', tenant: 'seoul', name: '잠실역 8번출구 롯데월드몰', address: '서울 송파구 올림픽로 300', bikes: 21, capacity: 26, latitude: 37.5133, longitude: 127.1001 },
  { id: 'seoul-seokchon', tenant: 'seoul', name: '석촌호수 동호 입구', address: '서울 송파구 잠실로 148', bikes: 3, capacity: 18, latitude: 37.5067, longitude: 127.1066 },
  { id: 'seoul-snu', tenant: 'seoul', name: '서울대입구역 3번출구', address: '서울 관악구 관악로 164', bikes: 12, capacity: 18, latitude: 37.4812, longitude: 126.9527 },

  // 노원·강북·은평
  { id: 'seoul-nowon', tenant: 'seoul', name: '노원역 4번출구', address: '서울 노원구 상계로 69', bikes: 14, capacity: 18, latitude: 37.6551, longitude: 127.0613 },
  { id: 'seoul-suyu', tenant: 'seoul', name: '수유역 6번출구', address: '서울 강북구 도봉로 328', bikes: 2, capacity: 16, latitude: 37.638, longitude: 127.0257 },
  { id: 'seoul-bulgwang', tenant: 'seoul', name: '불광역 NC백화점 앞', address: '서울 은평구 불광로 20', bikes: 6, capacity: 14, latitude: 37.6104, longitude: 126.9298 },

  // 대전광역시 타슈 (10곳)
  { id: 'daejeon-cityhall', tenant: 'daejeon', name: '둔산동 시청역 5번출구', address: '대전 서구 둔산로 100', bikes: 16, capacity: 20, latitude: 36.3512, longitude: 127.3865 },
  { id: 'daejeon-expo', tenant: 'daejeon', name: '엑스포과학공원 한빛탑', address: '대전 유성구 대덕대로 480', bikes: 19, capacity: 24, latitude: 36.3765, longitude: 127.3881 },
  { id: 'daejeon-arboretum', tenant: 'daejeon', name: '한밭수목원 서원 입구', address: '대전 서구 둔산대로 169', bikes: 2, capacity: 18, latitude: 36.3688, longitude: 127.388 },
  { id: 'daejeon-kaist', tenant: 'daejeon', name: 'KAIST 정문', address: '대전 유성구 대학로 291', bikes: 13, capacity: 18, latitude: 36.3679, longitude: 127.3652 },
  { id: 'daejeon-yuseong', tenant: 'daejeon', name: '유성온천역 7번출구', address: '대전 유성구 계룡로 125', bikes: 2, capacity: 16, latitude: 36.3538, longitude: 127.3414 },
  { id: 'daejeon-cnu', tenant: 'daejeon', name: '충남대학교 정문', address: '대전 유성구 대학로 99', bikes: 15, capacity: 20, latitude: 36.3627, longitude: 127.3449 },
  { id: 'daejeon-station', tenant: 'daejeon', name: '대전역 서광장', address: '대전 동구 중앙로 215', bikes: 1, capacity: 18, latitude: 36.3324, longitude: 127.4342 },
  { id: 'daejeon-eunhaeng', tenant: 'daejeon', name: '은행동 으능정이 거리', address: '대전 중구 중앙로 170', bikes: 12, capacity: 16, latitude: 36.3282, longitude: 127.4272 },
  { id: 'daejeon-seodaejeon', tenant: 'daejeon', name: '서대전네거리역 2번출구', address: '대전 중구 계룡로 882', bikes: 6, capacity: 14, latitude: 36.3227, longitude: 127.4121 },
  { id: 'daejeon-worldcup', tenant: 'daejeon', name: '대전월드컵경기장역', address: '대전 유성구 월드컵대로 32', bikes: 4, capacity: 14, latitude: 36.3653, longitude: 127.3249 },

  // 세종특별자치시 어울링 (4곳)
  { id: 'sejong-lake', tenant: 'sejong', name: '세종호수공원 중앙광장', address: '세종 다솜로 216', bikes: 16, capacity: 20, latitude: 36.4986, longitude: 127.2719 },
  { id: 'sejong-gov', tenant: 'sejong', name: '정부세종청사 남측', address: '세종 도움6로 11', bikes: 2, capacity: 16, latitude: 36.5041, longitude: 127.265 },
  { id: 'sejong-terminal', tenant: 'sejong', name: '세종고속시외버스터미널', address: '세종 갈매로 37-12', bikes: 12, capacity: 16, latitude: 36.4704, longitude: 127.2798 },
  { id: 'sejong-bridge', tenant: 'sejong', name: '이응다리(금강보행교) 남측', address: '세종 보람동 628', bikes: 3, capacity: 16, latitude: 36.4809, longitude: 127.2896 },

  // 창원시 누비자 (4곳)
  { id: 'changwon-yongji', tenant: 'changwon', name: '용지호수공원 정문', address: '경남 창원시 의창구 용지로 169', bikes: 15, capacity: 20, latitude: 35.2356, longitude: 128.6817 },
  { id: 'changwon-square', tenant: 'changwon', name: '창원광장 시청 앞', address: '경남 창원시 성산구 중앙대로 151', bikes: 3, capacity: 16, latitude: 35.2279, longitude: 128.6811 },
  { id: 'changwon-sangnam', tenant: 'changwon', name: '상남분수광장', address: '경남 창원시 성산구 마디미로 28', bikes: 18, capacity: 22, latitude: 35.2225, longitude: 128.6844 },
  { id: 'changwon-station', tenant: 'changwon', name: '창원중앙역 광장', address: '경남 창원시 의창구 상남로 383', bikes: 2, capacity: 16, latitude: 35.2528, longitude: 128.6989 },

  // 경주시 타실라 (4곳)
  { id: 'gyeongju-hwangridan', tenant: 'gyeongju', name: '황리단길 대릉원 입구', address: '경북 경주시 포석로 1080', bikes: 17, capacity: 20, latitude: 35.838, longitude: 129.2096 },
  { id: 'gyeongju-cheomseongdae', tenant: 'gyeongju', name: '첨성대 동부사적지', address: '경북 경주시 인왕동 839-1', bikes: 2, capacity: 16, latitude: 35.8347, longitude: 129.219 },
  { id: 'gyeongju-donggung', tenant: 'gyeongju', name: '동궁과 월지 매표소 앞', address: '경북 경주시 원화로 102', bikes: 12, capacity: 16, latitude: 35.8348, longitude: 129.2266 },
  { id: 'gyeongju-bomun', tenant: 'gyeongju', name: '보문호수 수상공연장', address: '경북 경주시 보문로 424', bikes: 5, capacity: 14, latitude: 35.8453, longitude: 129.282 },

  // 전주시 전주 꽃싱이 (3곳)
  { id: 'jeonju-hanok', tenant: 'jeonju', name: '전주한옥마을 경기전 앞', address: '전북 전주시 완산구 태조로 44', bikes: 14, capacity: 18, latitude: 35.8154, longitude: 127.1499 },
  { id: 'jeonju-station', tenant: 'jeonju', name: '전주역 첫마중길', address: '전북 전주시 덕진구 동부대로 680', bikes: 2, capacity: 14, latitude: 35.8498, longitude: 127.1618 },
  { id: 'jeonju-deokjin', tenant: 'jeonju', name: '덕진공원 연화정', address: '전북 전주시 덕진구 권삼득로 390', bikes: 9, capacity: 14, latitude: 35.8482, longitude: 127.1213 },

  // 여수시 여수랑 (3곳)
  { id: 'yeosu-expo', tenant: 'yeosu', name: '여수엑스포역 광장', address: '전남 여수시 망양로 2', bikes: 16, capacity: 20, latitude: 34.753, longitude: 127.7484 },
  { id: 'yeosu-yisunsin', tenant: 'yeosu', name: '이순신광장 앞', address: '전남 여수시 중앙동 385-6', bikes: 3, capacity: 16, latitude: 34.7393, longitude: 127.7347 },
  { id: 'yeosu-ungcheon', tenant: 'yeosu', name: '웅천친수공원 해변', address: '전남 여수시 웅천남4로 17', bikes: 11, capacity: 16, latitude: 34.7495, longitude: 127.6746 },

  // 순천시 온누리 (3곳)
  { id: 'suncheon-garden', tenant: 'suncheon', name: '순천만국가정원 동문', address: '전남 순천시 국가정원1호길 47', bikes: 15, capacity: 18, latitude: 34.9288, longitude: 127.5094 },
  { id: 'suncheon-station', tenant: 'suncheon', name: '순천역 광장', address: '전남 순천시 팔마로 135', bikes: 2, capacity: 14, latitude: 34.9457, longitude: 127.5034 },
  { id: 'suncheon-lake', tenant: 'suncheon', name: '조례호수공원', address: '전남 순천시 왕지4길 14', bikes: 8, capacity: 14, latitude: 34.9604, longitude: 127.5236 },

  // 부산 기장군 타반나 (3곳)
  { id: 'gijang-osiria', tenant: 'gijang', name: '오시리아역 광장', address: '부산 기장군 기장읍 당사로 24', bikes: 14, capacity: 18, latitude: 35.1972, longitude: 129.2082 },
  { id: 'gijang-station', tenant: 'gijang', name: '기장역 1번출구', address: '부산 기장군 기장읍 차성동로 86', bikes: 2, capacity: 14, latitude: 35.2446, longitude: 129.2188 },
  { id: 'gijang-ilgwang', tenant: 'gijang', name: '일광해수욕장 입구', address: '부산 기장군 일광읍 삼성리 40', bikes: 11, capacity: 14, latitude: 35.2602, longitude: 129.234 },

  // 김해시 타고가야 (2곳)
  { id: 'gimhae-suro', tenant: 'gimhae', name: '수로왕릉역 2번출구', address: '경남 김해시 김해대로 2246', bikes: 13, capacity: 16, latitude: 35.2323, longitude: 128.8726 },
  { id: 'gimhae-yeonji', tenant: 'gimhae', name: '연지공원역 앞', address: '경남 김해시 금관대로 1368', bikes: 3, capacity: 14, latitude: 35.2496, longitude: 128.8689 },

  // 원주시 e바퀴로 (3곳)
  { id: 'wonju-station', tenant: 'wonju', name: '원주역 광장', address: '강원 원주시 북원로 1860', bikes: 15, capacity: 18, latitude: 37.3585, longitude: 127.9126 },
  { id: 'wonju-innovation', tenant: 'wonju', name: '원주혁신도시 미리내공원', address: '강원 원주시 반곡동 1898', bikes: 2, capacity: 14, latitude: 37.3266, longitude: 127.9813 },
  { id: 'wonju-hangji', tenant: 'wonju', name: '원주천 행구수변공원', address: '강원 원주시 행구동 1488', bikes: 9, capacity: 14, latitude: 37.3435, longitude: 127.9598 },

  // 보령시 달려보령 (2곳)
  { id: 'boryeong-daecheon', tenant: 'boryeong', name: '대천해수욕장 머드광장', address: '충남 보령시 머드로 123', bikes: 14, capacity: 18, latitude: 36.3065, longitude: 126.5162 },
  { id: 'boryeong-station', tenant: 'boryeong', name: '대천역 광장', address: '충남 보령시 대해로 116', bikes: 2, capacity: 14, latitude: 36.3404, longitude: 126.588 },

  // 홍성·예산 내포씽 (2곳)
  { id: 'naepo-gov', tenant: 'naepo', name: '충남도청 남문 광장', address: '충남 홍성군 홍북읍 충남대로 21', bikes: 12, capacity: 16, latitude: 36.6588, longitude: 126.6728 },
  { id: 'naepo-hongye', tenant: 'naepo', name: '홍예공원 입구', address: '충남 홍성군 홍북읍 홍예공원로 10', bikes: 3, capacity: 14, latitude: 36.6542, longitude: 126.6634 },

  // 공주시 백제씽씽 공주 (2곳)
  { id: 'gongju-gongsanseong', tenant: 'gongju', name: '공산성 금서루 앞', address: '충남 공주시 웅진로 280', bikes: 12, capacity: 16, latitude: 36.4628, longitude: 127.1264 },
  { id: 'gongju-sin', tenant: 'gongju', name: '신관공원 금강둔치', address: '충남 공주시 전막1길 25', bikes: 2, capacity: 14, latitude: 36.4718, longitude: 127.1235 },

  // 부여군 백제씽씽 부여 (2곳)
  { id: 'buyeo-gungnamji', tenant: 'buyeo', name: '궁남지 주차장 입구', address: '충남 부여군 부여읍 궁남로 52', bikes: 13, capacity: 16, latitude: 36.2704, longitude: 126.9124 },
  { id: 'buyeo-busosanseong', tenant: 'buyeo', name: '부소산성 정문', address: '충남 부여군 부여읍 부소로 31', bikes: 3, capacity: 14, latitude: 36.2886, longitude: 126.9125 },

  // 거창군 그린씽 (2곳)
  { id: 'geochang-office', tenant: 'geochang', name: '거창군청 앞 광장', address: '경남 거창군 거창읍 중앙로 103', bikes: 11, capacity: 14, latitude: 35.6867, longitude: 127.9095 },
  { id: 'geochang-changpowon', tenant: 'geochang', name: '거창창포원 입구', address: '경남 거창군 남상면 창포원길 21-1', bikes: 2, capacity: 14, latitude: 35.6544, longitude: 127.9636 },

  // 함안군 아라씽씽 (2곳)
  { id: 'haman-gaya', tenant: 'haman', name: '함안군청 가야읍 광장', address: '경남 함안군 가야읍 말산로 1', bikes: 11, capacity: 14, latitude: 35.2725, longitude: 128.4065 },
  { id: 'haman-museum', tenant: 'haman', name: '함안박물관 말이산고분군', address: '경남 함안군 가야읍 고분길 153-31', bikes: 2, capacity: 14, latitude: 35.2654, longitude: 128.4044 },
];

export function stationCount(station: Station) {
  if (station.bikes === null) return '수량 확인 불가';
  const label = tenantFor(station.tenant).rental ? '대여 가능' : '공개 재고';
  return label + ' ' + station.bikes + '대';
}

export function tenantFor(id: TenantId) {
  return tenants.find((tenant) => tenant.id === id) ?? tenants[0];
}

export const bikeTenant: TenantId = 'demo';

export function isDemoBike(id: string | undefined): id is string {
  return !!id && /^01234[567]$/.test(id);
}
