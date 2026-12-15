import type { MapCoordinate } from './map-camera';

export const tenants = [
  { id: 'demo', name: '강원특별자치도 속초시', serviceName: '속초랑', rental: true, label: '공공자전거' },
  { id: 'seoul', name: '서울특별시', serviceName: '따릉이', rental: false, label: '공공자전거' },
  { id: 'gijang', name: '부산광역시 기장군', serviceName: '타반나', rental: false, label: '공공자전거' },
  { id: 'daejeon', name: '대전광역시', serviceName: '타슈', rental: false, label: '공공자전거' },
  { id: 'sejong', name: '세종특별자치시', serviceName: '어울링', rental: false, label: '공공자전거' },
  { id: 'gongju', name: '충청남도 공주시', serviceName: '백제씽씽 공주', rental: false, label: '공공자전거' },
  { id: 'yeosu', name: '전라남도 여수시', serviceName: '여수랑', rental: false, label: '공공자전거' },
  { id: 'suncheon', name: '전라남도 순천시', serviceName: '온누리', rental: false, label: '공공자전거' },
  { id: 'gyeongju', name: '경상북도 경주시', serviceName: '타실라', rental: false, label: '공공자전거' },
  { id: 'changwon', name: '경상남도 창원시', serviceName: '누비자', rental: false, label: '공공자전거' },
  { id: 'geochang', name: '경상남도 거창군', serviceName: '그린씽', rental: false, label: '공공자전거' },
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
  // 강원특별자치도 속초시 속초랑 (QR 대여·반납 연동 지역 - 60곳, 시내·해변·호수·설악 권역 전역 배치)
  // 1. 청초호 · 엑스포 · 조양동 권역 (14곳)
  { id: 'central', tenant: 'demo', name: '청초호 호수공원', address: '강원 속초시 엑스포로 140', bikes: 16, capacity: 20, latitude: 38.1912, longitude: 128.5861 },
  { id: 'gallery', tenant: 'demo', name: '속초해수욕장 정문', address: '강원 속초시 해오름로 190', bikes: 12, capacity: 18, latitude: 38.1905, longitude: 128.6033 },
  { id: 'square', tenant: 'demo', name: '속초고속버스터미널', address: '강원 속초시 동해대로 3988', bikes: 0, capacity: 16, latitude: 38.1909, longitude: 128.5988 },
  { id: 'sokcho-expo-tower', tenant: 'demo', name: '속초 엑스포타워 광장', address: '강원 속초시 엑스포로 72', bikes: 19, capacity: 22, latitude: 38.1932, longitude: 128.5844 },
  { id: 'sokcho-yacht', tenant: 'demo', name: '청초호 요트마리나', address: '강원 속초시 엑스포로 109', bikes: 3, capacity: 16, latitude: 38.1948, longitude: 128.5892 },
  { id: 'sokcho-emart', tenant: 'demo', name: '속초 이마트 정문', address: '강원 속초시 설악금강대교로 12', bikes: 14, capacity: 18, latitude: 38.1901, longitude: 128.5924 },
  { id: 'sokcho-joyang-office', tenant: 'demo', name: '조양동 행정복지센터', address: '강원 속초시 청초호반로 176', bikes: 2, capacity: 14, latitude: 38.1879, longitude: 128.5876 },
  { id: 'sokcho-joyang-xi', tenant: 'demo', name: '조양 자이아파트 사거리', address: '강원 속초시 조양로 125', bikes: 15, capacity: 20, latitude: 38.1856, longitude: 128.5912 },
  { id: 'sokcho-joyang-hyundai', tenant: 'demo', name: '조양 현대아파트 입구', address: '강원 속초시 동해대로 4065', bikes: 8, capacity: 16, latitude: 38.1886, longitude: 128.5955 },
  { id: 'sokcho-joyang-booyoung', tenant: 'demo', name: '조양 부영아파트 앞', address: '강원 속초시 새마을길 48', bikes: 1, capacity: 16, latitude: 38.1842, longitude: 128.5848 },
  { id: 'sokcho-beach-south', tenant: 'demo', name: '속초해수욕장 남문', address: '강원 속초시 해오름로 152', bikes: 17, capacity: 20, latitude: 38.1872, longitude: 128.6041 },
  { id: 'sokcho-beach-eye', tenant: 'demo', name: '속초아이 대관람차 광장', address: '강원 속초시 청호해안길 2', bikes: 21, capacity: 24, latitude: 38.1924, longitude: 128.6026 },
  { id: 'sokcho-oeongchi-port', tenant: 'demo', name: '외옹치항 방파제 입구', address: '강원 속초시 외옹치항길 28', bikes: 4, capacity: 14, latitude: 38.1836, longitude: 128.6062 },
  { id: 'sokcho-badahyanggi', tenant: 'demo', name: '외옹치 바다향기로 입구', address: '강원 속초시 대포항길 186', bikes: 11, capacity: 16, latitude: 38.1812, longitude: 128.6074 },

  // 2. 중앙동 · 동명동 · 금호동 · 아바이마을 권역 (12곳)
  { id: 'river', tenant: 'demo', name: '속초항 크루즈터미널', address: '강원 속초시 청초호반로 72', bikes: null, capacity: 14, latitude: 38.1972, longitude: 128.5994 },
  { id: 'sokcho-market', tenant: 'demo', name: '속초관광수산시장', address: '강원 속초시 중앙로147번길 16', bikes: 3, capacity: 16, latitude: 38.2044, longitude: 128.5901 },
  { id: 'sokcho-abai', tenant: 'demo', name: '아바이마을 갯배선착장', address: '강원 속초시 청호로 122', bikes: 18, capacity: 22, latitude: 38.2022, longitude: 128.5944 },
  { id: 'sokcho-cityhall', tenant: 'demo', name: '속초시청 앞 광장', address: '강원 속초시 중앙로 183', bikes: 9, capacity: 16, latitude: 38.207, longitude: 128.5918 },
  { id: 'sokcho-intercity', tenant: 'demo', name: '속초시외버스터미널', address: '강원 속초시 장안로 16', bikes: 2, capacity: 18, latitude: 38.2107, longitude: 128.5924 },
  { id: 'sokcho-dongmyeong', tenant: 'demo', name: '동명항 활어센터 앞', address: '강원 속초시 영금정로 33', bikes: 16, capacity: 20, latitude: 38.2116, longitude: 128.5988 },
  { id: 'sokcho-yeonggeumjeong', tenant: 'demo', name: '영금정 전망대 입구', address: '강원 속초시 영금정로 43', bikes: 4, capacity: 16, latitude: 38.2134, longitude: 128.6001 },
  { id: 'sokcho-lighthouse', tenant: 'demo', name: '속초등대전망대 아래', address: '강원 속초시 영금정로5길 8-28', bikes: 13, capacity: 16, latitude: 38.2145, longitude: 128.5986 },
  { id: 'sokcho-rodeo', tenant: 'demo', name: '속초 로데오거리 중앙', address: '강원 속초시 로데오1길 18', bikes: 1, capacity: 16, latitude: 38.2054, longitude: 128.5921 },
  { id: 'sokcho-postoffice', tenant: 'demo', name: '속초우체국 사거리', address: '강원 속초시 중앙로 146', bikes: 11, capacity: 16, latitude: 38.2036, longitude: 128.5878 },
  { id: 'sokcho-suhyup', tenant: 'demo', name: '속초수협 공판장 앞', address: '강원 속초시 중앙부두길 56', bikes: 7, capacity: 14, latitude: 38.2041, longitude: 128.5948 },
  { id: 'sokcho-cheongho-beach', tenant: 'demo', name: '청호해수욕장 입구', address: '강원 속초시 청호해안길 75', bikes: 15, capacity: 18, latitude: 38.1995, longitude: 128.5978 },

  // 3. 영랑호 · 영랑동 · 장사동 · 교동 권역 (14곳)
  { id: 'forest', tenant: 'demo', name: '영랑호 범바위 입구', address: '강원 속초시 영랑호반길 170', bikes: 2, capacity: 16, latitude: 38.2218, longitude: 128.5792 },
  { id: 'library', tenant: 'demo', name: '속초시립도서관', address: '강원 속초시 미시령로 3307', bikes: 7, capacity: 14, latitude: 38.2098, longitude: 128.5746, stale: true },
  { id: 'sokcho-canoe', tenant: 'demo', name: '영랑호 카누경기장', address: '강원 속초시 영랑호반길 115', bikes: 17, capacity: 20, latitude: 38.2179, longitude: 128.5831 },
  { id: 'sokcho-lake-bridge', tenant: 'demo', name: '영랑호수윗길 북측', address: '강원 속초시 영랑호반길 245', bikes: 3, capacity: 16, latitude: 38.2268, longitude: 128.5812 },
  { id: 'sokcho-hwarang', tenant: 'demo', name: '영랑호 화랑도체험장', address: '강원 속초시 영랑호반길 320', bikes: 12, capacity: 16, latitude: 38.2252, longitude: 128.5728 },
  { id: 'sokcho-yeongnang-coast', tenant: 'demo', name: '영랑해안길 산책로', address: '강원 속초시 영랑해안길 149', bikes: 14, capacity: 18, latitude: 38.2234, longitude: 128.5936 },
  { id: 'sokcho-deungdae-beach', tenant: 'demo', name: '등대해수욕장 광장', address: '강원 속초시 영랑해안길 101', bikes: 2, capacity: 18, latitude: 38.2188, longitude: 128.5964 },
  { id: 'sokcho-jangsa-port', tenant: 'demo', name: '장사항 어촌체험마을', address: '강원 속초시 장사항해안길 58', bikes: 16, capacity: 20, latitude: 38.2348, longitude: 128.5866 },
  { id: 'sokcho-sajin-port', tenant: 'demo', name: '사진항 방파제 입구', address: '강원 속초시 영랑해안길 215', bikes: 5, capacity: 14, latitude: 38.2294, longitude: 128.5898 },
  { id: 'sokcho-gyodong-office', tenant: 'demo', name: '교동 행정복지센터', address: '강원 속초시 교동로 52', bikes: 13, capacity: 16, latitude: 38.2016, longitude: 128.5812 },
  { id: 'sokcho-medical', tenant: 'demo', name: '속초의료원 정문', address: '강원 속초시 영랑호반길 3', bikes: 2, capacity: 16, latitude: 38.2134, longitude: 128.5865 },
  { id: 'sokcho-gyodong-food', tenant: 'demo', name: '교동 먹거리단지 입구', address: '강원 속초시 먹거리4길 18', bikes: 19, capacity: 22, latitude: 38.1984, longitude: 128.5784 },
  { id: 'sokcho-gyodong-hanshin', tenant: 'demo', name: '교동 한신더휴 아파트 앞', address: '강원 속초시 청대로 285', bikes: 6, capacity: 16, latitude: 38.2048, longitude: 128.5772 },
  { id: 'sokcho-highschool', tenant: 'demo', name: '속초고등학교 정문', address: '강원 속초시 교동로 112', bikes: 1, capacity: 16, latitude: 38.2066, longitude: 128.5836 },

  // 4. 노학동 · 척산온천 · 설악동 권역 (10곳)
  { id: 'sokcho-stadium', tenant: 'demo', name: '속초종합운동장 정문', address: '강원 속초시 미시령로 3110', bikes: 15, capacity: 20, latitude: 38.2012, longitude: 128.5628 },
  { id: 'sokcho-museum', tenant: 'demo', name: '속초시립박물관 입구', address: '강원 속초시 신흥2길 16', bikes: 12, capacity: 16, latitude: 38.2068, longitude: 128.5504 },
  { id: 'sokcho-cheoksan-spa', tenant: 'demo', name: '척산온천 휴양촌 앞', address: '강원 속초시 관광로 327', bikes: 3, capacity: 16, latitude: 38.1986, longitude: 128.5452 },
  { id: 'sokcho-footbath', tenant: 'demo', name: '척산족욕공원 광장', address: '강원 속초시 관광로 277', bikes: 16, capacity: 18, latitude: 38.1962, longitude: 128.5508 },
  { id: 'sokcho-nohak-office', tenant: 'demo', name: '노학동 행정복지센터', address: '강원 속초시 미시령로 3212', bikes: 8, capacity: 16, latitude: 38.2038, longitude: 128.5678 },
  { id: 'sokcho-sorano', tenant: 'demo', name: '한화리조트 설악 쏘라노', address: '강원 속초시 미시령로2983번길 111', bikes: 18, capacity: 22, latitude: 38.2112, longitude: 128.5456 },
  { id: 'sokcho-waterpia', tenant: 'demo', name: '설악워터피아 입구', address: '강원 속초시 미시령로2983번길 88', bikes: 2, capacity: 18, latitude: 38.2089, longitude: 128.5418 },
  { id: 'sokcho-seorak-gate', tenant: 'demo', name: '설악산 소공원 진입광장', address: '강원 속초시 설악산로 833', bikes: 14, capacity: 20, latitude: 38.1726, longitude: 128.4986 },
  { id: 'sokcho-seorak-b', tenant: 'demo', name: '설악동 B지구 상가 앞', address: '강원 속초시 설악산로 470', bikes: 4, capacity: 16, latitude: 38.1695, longitude: 128.5324 },
  { id: 'sokcho-ssangcheon', tenant: 'demo', name: '쌍천 자전거도로 입구', address: '강원 속초시 설악산로 240', bikes: 11, capacity: 16, latitude: 38.1668, longitude: 128.5642 },

  // 5. 대포동 · 대포항 · 도문동 · 물치 권역 (10곳)
  { id: 'sokcho-daepo', tenant: 'demo', name: '대포항 친수광장', address: '강원 속초시 대포항희망길 53', bikes: 4, capacity: 16, latitude: 38.1742, longitude: 128.6095 },
  { id: 'sokcho-daepo-market', tenant: 'demo', name: '대포항 수산시장 입구', address: '강원 속초시 대포항희망길 68', bikes: 17, capacity: 20, latitude: 38.1761, longitude: 128.6084 },
  { id: 'sokcho-daepo-office', tenant: 'demo', name: '대포동 행정복지센터', address: '강원 속초시 대포항길 62', bikes: 9, capacity: 14, latitude: 38.1732, longitude: 128.6024 },
  { id: 'sokcho-haemaji', tenant: 'demo', name: '설악해맞이공원 광장', address: '강원 속초시 동해대로 3664', bikes: 15, capacity: 18, latitude: 38.1648, longitude: 128.6104 },
  { id: 'sokcho-mulchi', tenant: 'demo', name: '내물치 방파제 입구', address: '강원 속초시 대포항길 12', bikes: 2, capacity: 14, latitude: 38.1618, longitude: 128.6112 },
  { id: 'sokcho-ramada', tenant: 'demo', name: '대포항 라마다호텔 앞', address: '강원 속초시 대포항희망길 106', bikes: 13, capacity: 16, latitude: 38.1778, longitude: 128.6088 },
  { id: 'sokcho-domun', tenant: 'demo', name: '상도문 돌담마을 입구', address: '강원 속초시 도문길 82', bikes: 11, capacity: 16, latitude: 38.1754, longitude: 128.5736 },
  { id: 'sokcho-hadomun', tenant: 'demo', name: '하도문 쌈채마을 정류장', address: '강원 속초시 설악산로 112', bikes: 3, capacity: 14, latitude: 38.1684, longitude: 128.5872 },
  { id: 'sokcho-industrial', tenant: 'demo', name: '속초농공단지 사거리', address: '강원 속초시 농공단지길 24', bikes: 14, capacity: 16, latitude: 38.1794, longitude: 128.5942 },
  { id: 'sokcho-ic', tenant: 'demo', name: '속초IC 환승정류장', address: '강원 속초시 미시령로 2950', bikes: 2, capacity: 16, latitude: 38.1942, longitude: 128.5698 },

  // 서울특별시 따릉이 (39곳 - 시연용 주요 역세권·한강·도심 전역 분포)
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

  // 부산광역시 기장군 타반나 (3곳)
  { id: 'gijang-osiria', tenant: 'gijang', name: '오시리아역 광장', address: '부산 기장군 기장읍 당사로 24', bikes: 14, capacity: 18, latitude: 35.1972, longitude: 129.2082 },
  { id: 'gijang-station', tenant: 'gijang', name: '기장역 1번출구', address: '부산 기장군 기장읍 차성동로 86', bikes: 2, capacity: 14, latitude: 35.2446, longitude: 129.2188 },
  { id: 'gijang-ilgwang', tenant: 'gijang', name: '일광해수욕장 입구', address: '부산 기장군 일광읍 삼성리 40', bikes: 11, capacity: 14, latitude: 35.2602, longitude: 129.234 },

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

  // 충청남도 공주시 백제씽씽 공주 (2곳)
  { id: 'gongju-gongsanseong', tenant: 'gongju', name: '공산성 금서루 앞', address: '충남 공주시 웅진로 280', bikes: 12, capacity: 16, latitude: 36.4628, longitude: 127.1264 },
  { id: 'gongju-sin', tenant: 'gongju', name: '신관공원 금강둔치', address: '충남 공주시 전막1길 25', bikes: 2, capacity: 14, latitude: 36.4718, longitude: 127.1235 },

  // 전라남도 여수시 여수랑 (3곳)
  { id: 'yeosu-expo', tenant: 'yeosu', name: '여수엑스포역 광장', address: '전남 여수시 망양로 2', bikes: 16, capacity: 20, latitude: 34.753, longitude: 127.7484 },
  { id: 'yeosu-yisunsin', tenant: 'yeosu', name: '이순신광장 앞', address: '전남 여수시 중앙동 385-6', bikes: 3, capacity: 16, latitude: 34.7393, longitude: 127.7347 },
  { id: 'yeosu-ungcheon', tenant: 'yeosu', name: '웅천친수공원 해변', address: '전남 여수시 웅천남4로 17', bikes: 11, capacity: 16, latitude: 34.7495, longitude: 127.6746 },

  // 전라남도 순천시 온누리 (3곳)
  { id: 'suncheon-garden', tenant: 'suncheon', name: '순천만국가정원 동문', address: '전남 순천시 국가정원1호길 47', bikes: 15, capacity: 18, latitude: 34.9288, longitude: 127.5094 },
  { id: 'suncheon-station', tenant: 'suncheon', name: '순천역 광장', address: '전남 순천시 팔마로 135', bikes: 2, capacity: 14, latitude: 34.9457, longitude: 127.5034 },
  { id: 'suncheon-lake', tenant: 'suncheon', name: '조례호수공원', address: '전남 순천시 왕지4길 14', bikes: 8, capacity: 14, latitude: 34.9604, longitude: 127.5236 },

  // 경상북도 경주시 타실라 (4곳)
  { id: 'gyeongju-hwangridan', tenant: 'gyeongju', name: '황리단길 대릉원 입구', address: '경북 경주시 포석로 1080', bikes: 17, capacity: 20, latitude: 35.838, longitude: 129.2096 },
  { id: 'gyeongju-cheomseongdae', tenant: 'gyeongju', name: '첨성대 동부사적지', address: '경북 경주시 인왕동 839-1', bikes: 2, capacity: 16, latitude: 35.8347, longitude: 129.219 },
  { id: 'gyeongju-donggung', tenant: 'gyeongju', name: '동궁과 월지 매표소 앞', address: '경북 경주시 원화로 102', bikes: 12, capacity: 16, latitude: 35.8348, longitude: 129.2266 },
  { id: 'gyeongju-bomun', tenant: 'gyeongju', name: '보문호수 수상공연장', address: '경북 경주시 보문로 424', bikes: 5, capacity: 14, latitude: 35.8453, longitude: 129.282 },

  // 경상남도 창원시 누비자 (4곳)
  { id: 'changwon-yongji', tenant: 'changwon', name: '용지호수공원 정문', address: '경남 창원시 의창구 용지로 169', bikes: 15, capacity: 20, latitude: 35.2356, longitude: 128.6817 },
  { id: 'changwon-square', tenant: 'changwon', name: '창원광장 시청 앞', address: '경남 창원시 성산구 중앙대로 151', bikes: 3, capacity: 16, latitude: 35.2279, longitude: 128.6811 },
  { id: 'changwon-sangnam', tenant: 'changwon', name: '상남분수광장', address: '경남 창원시 성산구 마디미로 28', bikes: 18, capacity: 22, latitude: 35.2225, longitude: 128.6844 },
  { id: 'changwon-station', tenant: 'changwon', name: '창원중앙역 광장', address: '경남 창원시 의창구 상남로 383', bikes: 2, capacity: 16, latitude: 35.2528, longitude: 128.6989 },

  // 경상남도 거창군 그린씽 (2곳)
  { id: 'geochang-office', tenant: 'geochang', name: '거창군청 앞 광장', address: '경남 거창군 거창읍 중앙로 103', bikes: 11, capacity: 14, latitude: 35.6867, longitude: 127.9095 },
  { id: 'geochang-changpowon', tenant: 'geochang', name: '거창창포원 입구', address: '경남 거창군 남상면 창포원길 21-1', bikes: 2, capacity: 14, latitude: 35.6544, longitude: 127.9636 },
];

export function stationCount(station: Station) {
  if (station.bikes === null) return '수량 확인 불가';
  return '대여 가능 ' + station.bikes + '대';
}

export function tenantFor(id: TenantId) {
  return tenants.find((tenant) => tenant.id === id) ?? tenants[0];
}

export const bikeTenant: TenantId = 'demo';

export function isDemoBike(id: string | undefined): id is string {
  return !!id && /^01234[567]$/.test(id);
}
