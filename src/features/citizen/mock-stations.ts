import type { Station, TenantId } from './data';

type HubSpec = {
  id: string;
  area: string;
  gu: string;
  road: string;
  latitude: number;
  longitude: number;
  count: number;
  /** Optional lat/lng spread radius in degrees (default ~0.0038 lat, ~0.0046 lng). */
  spreadLat?: number;
  spreadLng?: number;
  /** Optional bias so riverside hubs stay inland. */
  biasLat?: number;
  biasLng?: number;
};

const spotTemplates = [
  '역 1번출구',
  '역 4번출구',
  '사거리 북측',
  '주민센터 앞',
  '근린공원 입구',
  '문화센터 광장',
] as const;

const spotRoadOffsets = [14, 48, 86, 124, 168, 212] as const;

const radialVectors: readonly [latMul: number, lngMul: number][] = [
  [0.85, 0.35],
  [0.25, 0.95],
  [-0.7, 0.65],
  [-0.9, -0.25],
  [-0.2, -0.95],
  [0.7, -0.7],
];

const seoulHubs: readonly HubSpec[] = [
  // 종로구 · 중구 · 용산구 (6 hubs)
  { id: 'jongno3', area: '종로3가', gu: '종로구', road: '돈화문로', latitude: 37.5714, longitude: 126.9918, count: 6 },
  { id: 'anguk', area: '안국 북촌', gu: '종로구', road: '율곡로', latitude: 37.5792, longitude: 126.9854, count: 6 },
  { id: 'euljiro', area: '을지로3가', gu: '중구', road: '을지로', latitude: 37.5663, longitude: 126.991, count: 6 },
  { id: 'chungmuro', area: '충무로', gu: '중구', road: '퇴계로', latitude: 37.5612, longitude: 126.9942, count: 6 },
  { id: 'samgakji', area: '삼각지', gu: '용산구', road: '한강대로', latitude: 37.5347, longitude: 126.9731, count: 6, biasLat: 0.0012 },
  { id: 'hannam', area: '한남동', gu: '용산구', road: '독서당로', latitude: 37.5356, longitude: 127.0074, count: 6, biasLat: 0.0012 },

  // 성동구 · 광진구 · 동대문구 · 중랑구 (8 hubs)
  { id: 'oksu', area: '옥수동', gu: '성동구', road: '독서당로', latitude: 37.5426, longitude: 127.0182, count: 6, biasLat: 0.0012 },
  { id: 'majang', area: '마장동', gu: '성동구', road: '마장로', latitude: 37.5664, longitude: 127.0432, count: 6 },
  { id: 'guui', area: '구의동', gu: '광진구', road: '자양로', latitude: 37.5396, longitude: 127.0861, count: 6, biasLat: 0.001 },
  { id: 'gunja', area: '군자동', gu: '광진구', road: '천호대로', latitude: 37.5572, longitude: 127.0794, count: 6 },
  { id: 'cheongnyangni', area: '청량리', gu: '동대문구', road: '왕산로', latitude: 37.5806, longitude: 127.0468, count: 6 },
  { id: 'hoegi', area: '회기 경희대', gu: '동대문구', road: '회기로', latitude: 37.5902, longitude: 127.0568, count: 6 },
  { id: 'sangbong', area: '상봉동', gu: '중랑구', road: '망우로', latitude: 37.5964, longitude: 127.0858, count: 6 },
  { id: 'myeonmok', area: '면목동', gu: '중랑구', road: '면목로', latitude: 37.5858, longitude: 127.0875, count: 6 },

  // 성북구 · 강북구 · 도봉구 · 노원구 (7 hubs)
  { id: 'sungshin', area: '성신여대입구', gu: '성북구', road: '동소문로', latitude: 37.5926, longitude: 127.0165, count: 6 },
  { id: 'gireum', area: '길음뉴타운', gu: '성북구', road: '삼양로', latitude: 37.6038, longitude: 127.0249, count: 6 },
  { id: 'mia', area: '미아사거리', gu: '강북구', road: '도봉로', latitude: 37.6132, longitude: 127.0301, count: 6 },
  { id: 'changdong', area: '창동역', gu: '도봉구', road: '노해로', latitude: 37.6531, longitude: 127.0478, count: 6 },
  { id: 'ssangmun', area: '쌍문동', gu: '도봉구', road: '도봉로', latitude: 37.6485, longitude: 127.0347, count: 6 },
  { id: 'gongneung', area: '공릉 과기대', gu: '노원구', road: '공릉로', latitude: 37.6258, longitude: 127.0728, count: 6 },
  { id: 'junggye', area: '중계 은행사거리', gu: '노원구', road: '한글비석로', latitude: 37.6518, longitude: 127.0764, count: 6 },

  // 은평구 · 서대문구 · 마포구 (6 hubs)
  { id: 'yeonsinnae', area: '연신내', gu: '은평구', road: '통일로', latitude: 37.619, longitude: 126.921, count: 6 },
  { id: 'eungam', area: '응암동', gu: '은평구', road: '응암로', latitude: 37.5986, longitude: 126.9156, count: 6 },
  { id: 'gajwa', area: '가좌 남가좌동', gu: '서대문구', road: '증가로', latitude: 37.5718, longitude: 126.9182, count: 6 },
  { id: 'chungjeongno', area: '충정로 서대문', gu: '서대문구', road: '충정로', latitude: 37.5602, longitude: 126.9636, count: 6 },
  { id: 'sangam', area: '상암 DMC', gu: '마포구', road: '월드컵북로', latitude: 37.5796, longitude: 126.8902, count: 6, biasLat: 0.001 },
  { id: 'hapjeong', area: '합정 상수', gu: '마포구', road: '독막로', latitude: 37.5506, longitude: 126.9178, count: 6, biasLat: 0.0012 },

  // 강서구 · 양천구 · 구로구 · 금천구 · 영등포구 (8 hubs)
  { id: 'balsan', area: '발산동', gu: '강서구', road: '공항대로', latitude: 37.5586, longitude: 126.8376, count: 6 },
  { id: 'hwagok', area: '화곡동', gu: '강서구', road: '강서로', latitude: 37.5416, longitude: 126.8404, count: 6 },
  { id: 'sinjeong', area: '신정네거리', gu: '양천구', road: '신월로', latitude: 37.52, longitude: 126.8528, count: 6 },
  { id: 'sindorim', area: '신도림', gu: '구로구', road: '경인로', latitude: 37.5088, longitude: 126.8912, count: 6 },
  { id: 'gurodigital', area: '구로디지털단지', gu: '구로구', road: '디지털로', latitude: 37.4852, longitude: 126.9014, count: 6 },
  { id: 'gasan', area: '가산디지털단지', gu: '금천구', road: '가산디지털1로', latitude: 37.481, longitude: 126.8826, count: 6 },
  { id: 'dangsan', area: '당산 문래', gu: '영등포구', road: '당산로', latitude: 37.5238, longitude: 126.8962, count: 6, biasLat: -0.001 },
  { id: 'singil', area: '신길 대림', gu: '영등포구', road: '도신로', latitude: 37.5065, longitude: 126.9125, count: 6 },

  // 동작구 · 관악구 · 서초구 · 강남구 · 송파구 · 강동구 (12 hubs)
  { id: 'noryangjin', area: '노량진', gu: '동작구', road: '노량진로', latitude: 37.5112, longitude: 126.9422, count: 6, biasLat: -0.0012 },
  { id: 'sangdo', area: '상도 숭실대', gu: '동작구', road: '상도로', latitude: 37.4986, longitude: 126.9522, count: 6 },
  { id: 'sillim', area: '신림동', gu: '관악구', road: '신림로', latitude: 37.4842, longitude: 126.9296, count: 6 },
  { id: 'nakseongdae', area: '낙성대 봉천', gu: '관악구', road: '남부순환로', latitude: 37.4768, longitude: 126.9636, count: 6 },
  { id: 'yangjae', area: '양재동', gu: '서초구', road: '강남대로', latitude: 37.4846, longitude: 127.0342, count: 6 },
  { id: 'expressbus', area: '고속터미널 서래', gu: '서초구', road: '사평대로', latitude: 37.5018, longitude: 127.0018, count: 6, biasLat: -0.001 },
  { id: 'yeoksam', area: '역삼 언주', gu: '강남구', road: '논현로', latitude: 37.5038, longitude: 127.0365, count: 6 },
  { id: 'daechi', area: '대치 도곡', gu: '강남구', road: '선릉로', latitude: 37.4946, longitude: 127.0582, count: 6 },
  { id: 'suseo', area: '수서 일원', gu: '강남구', road: '광평로', latitude: 37.4876, longitude: 127.0996, count: 6 },
  { id: 'garak', area: '가락시장 문정', gu: '송파구', road: '송파대로', latitude: 37.4924, longitude: 127.1186, count: 6 },
  { id: 'olympic', area: '올림픽공원 방이', gu: '송파구', road: '위례성대로', latitude: 37.5162, longitude: 127.1216, count: 6 },
  { id: 'cheonho', area: '천호 길동', gu: '강동구', road: '천호대로', latitude: 37.5378, longitude: 127.1318, count: 5, biasLng: 0.0015 },
];

const daejeonHubs: readonly HubSpec[] = [
  // 서구 (6 hubs -> 30 stations)
  { id: 'dunsan', area: '둔산 갤러리아', gu: '서구', road: '대덕대로', latitude: 36.3518, longitude: 127.3782, count: 5 },
  { id: 'tanbang', area: '탄방동', gu: '서구', road: '문정로', latitude: 36.3452, longitude: 127.3894, count: 5 },
  { id: 'galma', area: '갈마동', gu: '서구', road: '갈마로', latitude: 36.3512, longitude: 127.3672, count: 5 },
  { id: 'wolpyeong', area: '월평동', gu: '서구', road: '청사로', latitude: 36.3586, longitude: 127.3638, count: 5 },
  { id: 'doma', area: '도마 배재대', gu: '서구', road: '도마로', latitude: 36.3168, longitude: 127.3752, count: 5 },
  { id: 'gwanjeo', area: '관저동', gu: '서구', road: '관저중로', latitude: 36.3016, longitude: 127.3358, count: 5 },

  // 유성구 (6 hubs -> 30 stations)
  { id: 'bongmyeong', area: '봉명동', gu: '유성구', road: '온천로', latitude: 36.3578, longitude: 127.3492, count: 5 },
  { id: 'gungdong', area: '궁동 어은동', gu: '유성구', road: '대학로', latitude: 36.3636, longitude: 127.3548, count: 5 },
  { id: 'noeun', area: '노은동', gu: '유성구', road: '은구비로', latitude: 36.3738, longitude: 127.3192, count: 5 },
  { id: 'banseok', area: '반석동', gu: '유성구', road: '반석로', latitude: 36.3914, longitude: 127.3144, count: 5 },
  { id: 'doan', area: '도안신도시', gu: '유성구', road: '도안대로', latitude: 36.3372, longitude: 127.3418, count: 5 },
  { id: 'gwanpyeong', area: '관평 테크노밸리', gu: '유성구', road: '테크노중앙로', latitude: 36.4252, longitude: 127.3924, count: 5 },

  // 중구 (4 hubs -> 20 stations)
  { id: 'daeheung', area: '대흥동', gu: '중구', road: '대종로', latitude: 36.3254, longitude: 127.4258, count: 5 },
  { id: 'oryong', area: '오룡 오류동', gu: '중구', road: '계룡로', latitude: 36.3282, longitude: 127.4058, count: 5 },
  { id: 'taepyeong', area: '태평동', gu: '중구', road: '태평로', latitude: 36.3264, longitude: 127.3924, count: 5 },
  { id: 'munhwa', area: '문화동 보문산', gu: '중구', road: '보문산로', latitude: 36.3142, longitude: 127.4168, count: 5 },

  // 동구 (3 hubs -> 15 stations)
  { id: 'yongjeon', area: '용전 복합터미널', gu: '동구', road: '동서대로', latitude: 36.3514, longitude: 127.4368, count: 5 },
  { id: 'daedong', area: '대동 우송대', gu: '동구', road: '동대전로', latitude: 36.3346, longitude: 127.4484, count: 5 },
  { id: 'gaoyang', area: '가양동', gu: '동구', road: '충정로', latitude: 36.3452, longitude: 127.4472, count: 5 },

  // 대덕구 (3 hubs -> 15 stations)
  { id: 'ojung', area: '오정동', gu: '대덕구', road: '한밭대로', latitude: 36.3568, longitude: 127.4174, count: 5 },
  { id: 'songchon', area: '송촌동', gu: '대덕구', road: '송촌북로', latitude: 36.3652, longitude: 127.4382, count: 5 },
  { id: 'sintanjin', area: '신탄진', gu: '대덕구', road: '신탄진로', latitude: 36.4494, longitude: 127.4292, count: 5 },
];

const capacities = [14, 16, 18, 20, 22, 24] as const;

function deterministicHash(seed: string): number {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function generateHubStations(tenant: TenantId, cityPrefix: string, hubs: readonly HubSpec[]): Station[] {
  const result: Station[] = [];

  for (const hub of hubs) {
    const spreadLat = hub.spreadLat ?? 0.0036;
    const spreadLng = hub.spreadLng ?? 0.0044;
    const biasLat = hub.biasLat ?? 0;
    const biasLng = hub.biasLng ?? 0;

    for (let index = 0; index < hub.count; index++) {
      const id = `${tenant}-m-${hub.id}-${index + 1}`;
      const hash = deterministicHash(id);
      const [latMul, lngMul] = radialVectors[index % radialVectors.length];
      const radiusFactor = 0.62 + ((hash % 48) / 100);
      const jitterLat = (((hash >> 4) % 15) - 7) * 0.00014;
      const jitterLng = (((hash >> 9) % 15) - 7) * 0.00018;

      const latitude = Number((hub.latitude + biasLat + latMul * spreadLat * radiusFactor + jitterLat).toFixed(4));
      const longitude = Number((hub.longitude + biasLng + lngMul * spreadLng * radiusFactor + jitterLng).toFixed(4));

      const capacity = capacities[hash % capacities.length];
      const roll = (hash >> 6) % 100;
      let bikes: number | null;
      let stale: boolean | undefined;

      if (roll === 0) {
        bikes = null;
      } else if (roll <= 4) {
        bikes = 0;
      } else if (roll <= 32) {
        // Deficit station -> return mileage incentive
        bikes = 1 + (hash % 4);
      } else if (roll <= 62) {
        // Surplus station -> rent mileage incentive
        const minSurplus = Math.min(capacity, 12);
        bikes = minSurplus + (hash % Math.max(1, capacity - minSurplus + 1));
      } else {
        // Balanced stock
        bikes = 5 + (hash % 6);
        if (roll === 99) stale = true;
      }

      const spotName = spotTemplates[index % spotTemplates.length];
      const roadNumber = spotRoadOffsets[index % spotRoadOffsets.length] + (hash % 23);

      result.push({
        id,
        tenant,
        name: `${hub.area} ${spotName}`,
        address: `${cityPrefix} ${hub.gu} ${hub.road} ${roadNumber}`,
        bikes,
        capacity,
        ...(stale ? { stale } : {}),
        latitude,
        longitude,
      });
    }
  }

  return result;
}

// 281 generated Seoul stations + 39 curated landmarks = 320 Seoul stations total
export const seoulMockStations: readonly Station[] = generateHubStations('seoul', '서울', seoulHubs);

// 110 generated Daejeon stations + 10 curated landmarks = 120 Daejeon stations total
export const daejeonMockStations: readonly Station[] = generateHubStations('daejeon', '대전', daejeonHubs);
