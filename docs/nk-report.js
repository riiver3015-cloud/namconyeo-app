// 고객 리포트 선택지 (관리자 현장 기록 + 리포트 화면이 같이 씀)
// 선택지를 바꾸려면 이 파일만 고치면 됩니다.
window.NK_REPORT = {
  // 사진으로 잰 상·중·하안부 비중(%)에 더하는 보정값. 실측이 있는 고객 14명과 비교한 평균 오차(2026-12-01): 사진은 이마를 짧게, 턱 쪽을 길게 봄
  FACE_BIAS: [6.3, -1.6, -4.7],
  // 남코녀 로고 (NAM-CO-NYEO_SG2_BLACK.png, 배경 투명). 리포트 표지에 씀
  LOGO: 'data:image/png;base64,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',
  // 사전 리포트 '컨설팅 당일 안내'의 준비물 문구. 비워 두면 그 칸이 안 나옴 (대표님이 정한 문구만 넣기)
  PRE_PREP: '',
  CONSULTANT: '이가람 | 남코녀 대표',
  // [키, 이름, 선택지, 여러 개 선택 가능?]
  BODY: [
    ['body', '체형', ['A형', 'I형', 'O형', 'H형', 'V형'], false],
  ],
  // 리포트 체형 페이지: 고객 체형 사진 1장 + 설명. img 가 비어 있으면 사진 없이 설명만 나옴.
  // [특징, 코디 방향, 피하면 좋은 것]  (V·H·O 는 일반 원칙 초안 — 대표님 기준으로 고쳐 주세요)
  BODY_INFO: {
    'A형': { img: 'img/body-A.jpg', look: '어깨보다 골반·허벅지 쪽이 상대적으로 넓어 보여, 무게중심이 아래에 있는 체형이에요.', how: '상의는 밝은 색·두께감 있는 소재로 상체에 볼륨을 주고, 어깨가 잡힌 재킷이나 블레이저로 어깨선을 살려요. 하의는 어두운 색의 스트레이트·테이퍼드 핏으로 정리하면 위아래 균형이 맞아 보여요.', avoid: '밝은 색 와이드 팬츠, 허벅지가 드러나는 스키니진, 큰 체크무늬 하의' },
    'I형': { img: 'img/body-I.jpg', look: '어깨·허리·골반 너비 차이가 크지 않고 전체적으로 슬림하고 길어 보이는 체형이에요.', how: '세미오버핏(내 어깨 +2~3cm)·와이드 핏으로 볼륨을 더하되 어깨·허리 라인은 살려요. 면·린넨 혼방처럼 두께감 있는 소재, 레이어드, 밝은 톤이나 톤온톤 배색으로 입체감을 주면 좋아요.', avoid: '몸에 딱 붙는 슬림핏 세팅, 얇은 소재 단품, 단색 단품만 입기' },
    'H형': { img: 'img/body-H.jpg?v=2', look: '어깨와 허리 너비가 비슷해, 위아래가 일자로 곧게 떨어지는 체형이에요.', how: '어깨가 살아 있는 재킷·셔츠로 상체 라인을 만들고, 허리선이 보이게 상의를 살짝 넣어 입거나 짧은 기장 아우터로 허리 위치를 잡아 주면 비율이 좋아 보여요.', avoid: '허리선이 사라지는 박시한 롱 상의 단품, 위아래 모두 큰 오버핏' },
    'V형': { img: 'img/body-V.jpg', look: '어깨가 넓고 허리·골반 쪽으로 좁아지는, 상체가 발달한 체형이에요.', how: '상체는 레귤러 핏과 차분한 색으로 정돈하고, 하의는 스트레이트·와이드 핏으로 볼륨을 더해 위아래 균형을 맞춰요. 브이넥·헨리넥처럼 목 주변이 트인 상의가 잘 어울려요.', avoid: '어깨 패드가 강한 재킷, 너무 붙는 상의, 하체가 가늘어 보이는 스키니진' },
    'O형': { img: 'img/body-O.jpg', look: '배·허리 쪽 볼륨이 있어 전체 실루엣이 둥글게 보이는 체형이에요.', how: '어두운 색 위주에 세로 라인이 생기는 코디(앞을 연 아우터, 세로 배색)로 길어 보이게 하고, 몸에 붙지 않고 떨어지는 레귤러~세미오버핏, 힘 있는 소재를 골라요.', avoid: '몸에 붙는 니트·티셔츠, 허리를 조이는 핏, 큰 가로 패턴, 너무 짧은 상의' },
  },
  // 리포트 골격 페이지: 고객 골격 사진 1장 + 설명 (일반 원칙 초안 — 대표님 기준으로 고쳐 주세요)
  BONE_INFO: {
    '스트레이트': { img: 'img/bone-straight.jpg', look: '근육이 붙기 쉽고 상체에 두께감이 있는 탄탄한 골격이에요. 가슴과 어깨가 입체적이고, 몸에 굴곡보다 볼륨감이 느껴져요.', how: '몸에 맞는 정핏·레귤러 핏으로 깔끔하게 입고, 면·울·가죽처럼 힘 있고 매끈한 소재가 잘 어울려요. 셔츠·슬랙스·테일러드 재킷처럼 단정하고 심플한 디자인이 가장 멋있어 보여요.', avoid: '너무 큰 오버핏, 얇고 흐물거리는 소재, 장식이나 레이어드가 많은 복잡한 코디' },
    '웨이브': { img: 'img/bone-wave.jpg', look: '뼈대와 근육이 가늘고 부드러운 골격이에요. 상체가 얇은 편이고 하체 쪽에 무게중심이 느껴져요.', how: '부드럽고 가벼운 소재(니트·저지·얇은 셔츠)에, 몸에 적당히 맞는 핏이 잘 어울려요. 짧은 기장 아우터나 상의를 넣어 입어 허리 위치를 높이면 비율이 좋아 보여요. 레이어드와 디테일로 상체에 볼륨을 더해요.', avoid: '두껍고 뻣뻣한 소재, 너무 큰 오버핏(옷에 묻혀 보여요), 긴 기장의 무거운 아우터' },
    '내추럴': { img: 'img/bone-natural.jpg', look: '관절과 뼈대가 크고 각이 느껴지는 골격이에요. 어깨가 넓고 프레임이 단단해, 살집보다 골격감이 먼저 보여요.', how: '여유 있는 세미오버·오버핏, 린넨·코듀로이·트위드처럼 자연스러운 질감의 소재가 잘 어울려요. 루즈한 셔츠, 와이드 팬츠, 레이어드로 편하게 툭 걸친 듯 입으면 멋이 살아요.', avoid: '몸에 딱 붙는 슬림핏, 광택 있고 매끈한 소재, 너무 각 잡힌 정장 핏' },
  },
  // 설명 글이 표의 얼굴형과 다른 얼굴형을 말하는지 (예: 표는 타원형, 글은 "둥근형으로 봤습니다")
  shapeClash: (shape, note) => { const m = String(note || '').match(/역삼각형|마름모형|타원형|둥근형|각진형|하트형|긴형/g) || []; return !!shape && m.length > 0 && !m.includes(shape); },
  // 얼굴 진단 (대표님 분석기준 4·5장 용어). [키, 이름, 선택지, 여러 개?, 묶음 제목]
  FACE: [
    ['face_shape', '얼굴형', ['타원형', '둥근형', '각진형', '긴형', '하트형', '역삼각형', '마름모형'], false, '얼굴형'],
    ['face_upper', '상안부', ['긴 편', '보통', '짧은 편'], false, '상 · 중 · 하안부 비율'],
    ['face_middle', '중안부', ['긴 편', '보통', '짧은 편'], false, '상 · 중 · 하안부 비율'],
    ['face_lower', '하안부', ['긴 편', '보통', '짧은 편'], false, '상 · 중 · 하안부 비율'],
    ['head_shape', '두상', ['균형 좋음', '정수리 납작', '뒤통수 납작', '옆두상 튀어나옴'], true, '두상'],
    ['eyes', '눈', ['크고 뚜렷', '보통', '작고 부드러움'], false, '이목구비'],
    ['nose', '코', ['크고 뚜렷', '보통', '작고 부드러움'], false, '이목구비'],
    ['mouth', '입', ['크고 뚜렷', '보통', '작고 부드러움'], false, '이목구비'],
    ['features_line', '전체 인상', ['직선적', '중간', '곡선적'], false, '이목구비'],
  ],
  IMAGE: [
    ['image', '어울리는 이미지', ['캐쥬얼', '댄디', '포멀', '스트리트', '아메카지'], true],
  ],
  STYLE: [
    ['상의', [
      ['top_neck', '넥라인', ['라운드넥', '브이넥', '헨리넥', '터틀넥', '카라넥'], true],
      ['top_fit', '핏', ['슬림핏(머슬핏)', '레귤러 핏', '세미오버핏', '오버핏'], true],
      ['top_fabric', '소재', ['니트', '데님', '면(코튼)', '린넨', '레이온'], true],
      ['top_detail', '디테일', ['무지', '프린팅', '로고', '절개선', '스트라이프'], true],
    ]],
    ['하의', [
      ['bottom_width', '너비', ['슬림', '레귤러', '세미와이드', '와이드', '엑스트라 와이드'], true],
      ['bottom_shape', '핏', ['슬림 일자핏', '와이드 일자핏', '둥근핏(커브드)'], true],
    ]],
    ['아우터', [
      ['outer_length', '기장', ['크롭', '기본', '하프', '롱'], true],
      ['outer_shoulder', '어깨선', ['레귤러', '드롭숄더', '래글런', '구조적인 어깨', '어깨패드'], true],
      ['outer_fabric', '소재', ['울·캐시미어', '데님', '가죽', '나일론', '코튼', '스웨이드', '무스탕'], true],
    ]],
  ],
  HAIR: [
    ['hair_thick', '모질', ['얇음', '중간', '두꺼움'], false],
    ['hair_amount', '숱', ['많음', '보통', '적음'], false],
    ['hair_curl', '곱슬기', ['직모', '반곱슬', '악성곱슬'], false],
    ['hair_forehead', '이마', ['넓음', '중간', '좁음'], false],
  ],
  // 앞머리 기장 · 다운펌 (초안 — 선택지는 대표님 기준으로 고쳐 주세요)
  HAIR_BANGS: ['올림 (이마 드러냄)', '눈썹 위', '눈썹 선', '눈썹~눈 사이', '눈 아래'],
  HAIR_DOWN: ['필요', '필요 없음'],
  // 두상 · 헤어라인 (현장에서 보이는 것만, 선택)
  HAIR_HEAD: ['뒤통수 납작', '정수리 납작', '옆머리 뜸', 'M자 헤어라인'],
  // 가르마 · 앞머리 덮기/까기 (헤어 진단)
  HAIR_PART: ['5:5', '6:4', '7:3', '가르마 없음'],
  HAIR_COVER: ['덮기', '까기', '사선 (반만)'],
  // 눈썹 모양 · 눈썹 매장 (메이크업 진단, 올인원)
  BROW_SHAPES: ['직선형', '올라간 직선형', '세미아치형'],
  // 올인원 메이크업 제품 (대표 결정 2026-12-28): 남자가 실제로 자주 쓰는 제품으로 고정하고, 메이크업 선생님은 호수 · 옵션만 고름
  // 구매 링크 = 무신사 큐레이터 링크(수수료, 대표 결정 2026-12-28). 사진은 img/mk-*.jpg. 무신사에 단품이 없는 것은 가장 가까운 구성(파운데이션 스틱 = 픽싱 미스트 세트, 트루 톤 = 2개 세트)
  MK_FOUND: { brand: '오브제', name: '내추럴 커버 파운데이션 스틱', opts: ['1호 아이보리 (21~22호)', '2호 베이지 (23호)', '3호 샌드 (25호)'], url: 'https://www.musinsa.com/curator/goods/fPdhOn3k', img: 'img/mk-found.jpg' },
  MK_LIPBALM: { brand: '비레디', opts: ['생기 립밤 1호 화사생기', '생기 립밤 2호 내추럴생기', '트루 톤 립밤'], url: { '생기': 'https://www.musinsa.com/curator/goods/iV46s9LA', '트루': 'https://www.musinsa.com/curator/goods/Stlbe5Zy' }, img: { '생기': 'img/mk-lip.jpg', '트루': 'img/mk-true.jpg' } },
  MK_TONE: { brand: '오브제', name: '내추럴 톤업 선크림', url: 'https://www.musinsa.com/curator/goods/oTr4XC4x', img: 'img/mk-tone.jpg' },
  MK_CONCEAL: { brand: '더샘', name: '커버 퍼펙션 팁 컨실러', opts: ['1호 클리어 베이지', '1.5호 내추럴 베이지', '2호 리치 베이지'], url: 'https://www.musinsa.com/curator/goods/KTamfDMC', img: 'img/mk-conc.jpg' },
  MK_CARE: [['세럼', '더마팩토리', '나이아신아마이드 20% 세럼', 'https://www.musinsa.com/curator/goods/fyaGDgN5', 'img/mk-serum.jpg'], ['수분크림', '토리든', '다이브인 저분자 히알루론산 크림', 'https://www.musinsa.com/curator/goods/7oLi4rIJ', 'img/mk-cream.png']],
  BROW_SHOP: '왕십리 베이유 (5만 원 할인)',
  // 리포트 03 컬러: 결과 설명 + 잘 어울리는 색 팔레트 (초안 — 대표님 기준으로 고쳐 주세요)
  COLOR_INFO: {
    '웜': '노란빛이 도는 따뜻한 색이 얼굴을 건강하고 화사하게 보여 줘요.',
    '쿨': '푸른빛이 도는 시원한 색이 얼굴을 깨끗하고 또렷하게 보여 줘요.',
    '고명도': '밝은 색을 얼굴 가까이(상의·이너)에 두면 인상이 환해져요.',
    '중명도': '너무 밝지도 어둡지도 않은 중간 밝기 색이 가장 자연스러워요.',
    '저명도': '깊고 어두운 색이 얼굴선을 또렷하게 잡아 줘요.',
    '고채도': '선명한 색을 포인트로 써도 얼굴이 옷에 묻히지 않아요.',
    '중채도': '쨍하지도 흐리지도 않은 중간 채도가 편안하게 어울려요.',
    '저채도': '회색빛이 살짝 섞인 차분한 색이 피부를 정돈해 보이게 해요.',
    '청도': '맑고 깨끗한 색이 잘 받아요. 탁한 색은 얼굴이 칙칙해 보일 수 있어요.',
    '탁도': '살짝 톤 다운된 뮤트 색이 자연스러워요. 너무 쨍한 원색은 피하세요.',
  },
  // [이름, 색상코드] — 온도(웜/쿨) × 밝기(고/중/저) 별 추천 팔레트
  PALETTE: {
    '웜 고명도': [['아이보리', '#F4ECDC'], ['크림', '#EFE3C8'], ['라이트 베이지', '#E3D2B4'], ['피치 베이지', '#E8C4A6'], ['카멜', '#C69C6D'], ['라이트 카키', '#BDB38A']],
    '웜 중명도': [['베이지', '#D8C3A0'], ['카멜', '#B88A5A'], ['카키', '#9C9468'], ['올리브', '#7C7A4A'], ['테라코타', '#B8674A'], ['머스타드', '#C49A3A']],
    '웜 저명도': [['브라운', '#6B4A33'], ['초콜릿', '#4A3326'], ['다크 올리브', '#4E4F2E'], ['버건디', '#6E2E2E'], ['딥 카키', '#5E5A3C'], ['인디고', '#33405E']],
    '쿨 고명도': [['퓨어 화이트', '#F7F8FA'], ['라이트 블루', '#C9DBEF'], ['라벤더', '#D9D3EC'], ['라이트 그레이', '#D7D9DD'], ['민트', '#CFE6E0'], ['스카이 블루', '#A9C6E6']],
    '쿨 중명도': [['그레이', '#9A9EA5'], ['블루', '#6F93C2'], ['인디고', '#4D5F86'], ['세이지', '#A3B1A6'], ['라벤더 그레이', '#A6A1BC'], ['네이비', '#2F3E63']],
    '쿨 저명도': [['네이비', '#1F2A44'], ['차콜', '#3A3D42'], ['블랙', '#161616'], ['딥 그린', '#22413A'], ['딥 인디고', '#2E3A5C'], ['와인', '#4E2236']],
  },
  COLOR_AVOID: {
    '웜': '형광빛·쨍한 블루, 차가운 회색, 새하얀 화이트와 블랙의 강한 대비',
    '쿨': '머스타드·오렌지·황토처럼 노란 기가 강한 색, 누런 베이지',
  },
  // 리포트 04 이미지: 고른 이미지별 한 줄 설명
  IMAGE_INFO: {
    '캐쥬얼': '편안하고 부드러운 호감형 이미지. 맨투맨·데님·니트·가디건처럼 일상에서 바로 입기 좋은 아이템이 중심이에요.',
    '댄디': '단정하고 지적인 훈훈한 이미지. 셔츠·슬랙스·니트·코트를 2~3가지 색으로 정돈해 입어요.',
    '포멀': '신뢰감 있고 성숙한 이미지. 재킷·셔츠·울 슬랙스·로퍼로 색은 적게, 실루엣은 깔끔하게 맞춰요.',
    '스트리트': '자유롭고 트렌디한 이미지. 오버핏·와이드 팬츠·후드·볼캡·레이어드로 개성을 살려요.',
    '아메카지': '빈티지하고 묵직한 남성미. 데님·워크재킷·체크셔츠·치노·부츠를 인디고·카키·브라운 톤으로 맞춰요.',
  },
  // 추천 헤어스타일 사진 (드라이브 '헤어스타일 사진' 폴더 → 비공개 저장소 lookbook/hair/IMG_번호.jpg)
  // [이름, [사진 번호...]]  — 대시보드 8단계에서 고르면 리포트 06에 사진 2장이 같이 나옴
  HAIR_STYLES: [
    ['댄디컷', ['9176', '9181']],
    ['시스루 댄디컷', ['9165', '9168']],
    ['필러스컷', ['9192']],
    ['덮은 머리 (긴 댄디)', ['9174', '9177']],
    ['가르마펌', ['9164', '9184']],
    ['가일컷', []],
    ['애즈펌', ['9179', '9188']],
    ['리프컷', ['9182', '9183']],
    ['세미리프컷', ['9191']],
    ['크롭컷', ['9169', '9170']],
    ['텍스처드 펌', ['9172', '9175']],
    ['볼륨펌', ['9171', '9173']],
    ['히피펌', ['9166', '9180']],
    ['울프컷', ['9187']],
  ],
  // 목록에서 뺀 헤어 (대표 결정, 2026-12-07). 고를 수는 없고, 예전에 고른 고객 리포트의 참고 사진에만 씀
  HAIR_OLD: [
    ['아이비리그컷', ['9190', '9189']], // 2026-12-12 뺌
    ['쉼표머리', ['9185', '9178']],
    ['사이드 가르마컷', ['9186', '9167']],
  ],
  GLASSES: [['none', '안경 착용 X'], ['horn', '뿔테 안경'], ['brow', '하금테 안경'], ['silver', '실버테 안경']],
  GLASS_RANKS: ['1st', '2nd', '3rd', '✕'],
  // 현장 기록의 퍼스널컬러 (onsite 열 이름 그대로)
  COLOR: [
    ['color_chroma', '채도', ['고채도', '중채도', '저채도'], 'linear-gradient(90deg,#d9d9d9,#e11d1d)'],
    ['color_value', '명도', ['고명도', '중명도', '저명도'], 'linear-gradient(90deg,#fff,#111)'],
    ['color_clarity', '청탁도', ['청도', '탁도'], 'linear-gradient(90deg,#1f3dff,#6b6b8a)'],
    ['color_temp', '온도', ['웜', '쿨', '뉴트럴'], 'linear-gradient(90deg,#f2a640,#3b8ee8)'],
  ],
  BONE: ['스트레이트', '웨이브', '내추럴'],
  REVISIT: [
    '컨설팅 신청해주셔서 감사합니다!',
    '오늘 컨설팅이 끝이 아니라, 앞으로 더 멋있어질 수 있도록 남코녀가 함께하겠습니다.',
    '[ 재방문 이벤트 ]',
    '남코녀를 다시 찾아주시는 고객님께는 컨설팅 3만 원 할인 혜택을 드립니다.',
    '2회차부터는 기존 분석 결과를 바탕으로 별도의 분석 시간 없이 2시간 내내 동행 쇼핑을 진행해요. 그만큼 더 여유롭게 다양한 옷을 입어보고 고르실 수 있습니다.',
    '계절이 바뀌어 새로운 옷이 필요하거나, 스타일에 다시 도움이 필요할 때 언제든 편하게 연락주세요 :)',
  ],
};
// 사전 리포트 "쇼핑 계획": AI 계획서의 쇼핑 목록(대표님용)에서 아이템 종류 · 예산 · 브랜드만 골라 "아이템 | 예산 | 브랜드" 줄로 만듦
// (supabase/functions/analyze/index.ts 의 shopLines 와 같은 코드. 한쪽을 고치면 다른 쪽도 고칠 것)
// 정확한 제품명, 매장 층, 대표님 메모는 고객에게 보여 주지 않음. 안 사는 줄(제외 · 입어만 보기)은 뺌
window.NK_SHOP_LINES = (plan) => {
  const BR = [['유니클로'], ['무신사 스탠다드', '무탠다드', '무신사스탠다드'], ['쿠에른'], ['인사일런스'], ['마인드브릿지'], ['마시모두띠', '마시모 두띠'], ['코스', 'COS'], ['폴로'], ['솔리드옴므'], ['노이스'], ['쿠어'], ['세터'], ['자라'], ['아디다스'], ['나이키'], ['닥터마틴'], ['드로우핏'], ['벨리에'], ['버윅']];
  const KIND = [
    ['코트', /코트/], ['데님 자켓', /트러커|데님 ?(자켓|재킷|아우터)|청자켓/], ['블루종', /블루종/], ['패딩', /패딩/], ['자켓', /블레이저|(네이비|울|테일러드|수트) ?(자켓|재킷)/], ['가디건', /가디건|카디건/],
    ['니트', /니트(?! ?(타이|백))|스웨터/], ['맨투맨', /맨투맨|스웨트/], ['셔츠', /(^|[^티])셔츠(?!.{0,3}스웨트)/], ['티셔츠', /티셔츠|(크루넥|흰|무지|화이트) ?티(?![가-힣])/],
    ['데님 팬츠', /데님(?! ?(자켓|재킷|아우터|셔츠|트러커))|청바지|[가-힣] 진(?![가-힣])|배럴진/], ['슬랙스', /슬랙스/], ['바지', /치노|바지|팬츠/],
    ['더비슈즈', /더비/], ['첼시부츠', /첼시/], ['로퍼', /로퍼/], ['구두', /구두/], ['운동화', /운동화|스니커즈|삼바/],
  ];
  const drop = /대안|[23]안|이미 |보유|입어만|입어보기만|피팅만|신겨만|다음에|건너|제외|빼기|가지 않|없으면|테스트용|확인만/;
  const out = [];
  for (const r of plan?.shopping || []) {
    const pr = String(r.priority ?? ''), it = String(r.item ?? ''), bg = String(r.budget ?? '');
    if (/제외|빼기|합계|총예산/.test(pr + ' ' + it.slice(0, 12)) || /^\s*(약 ?)?0원/.test(bg) || /피팅만|입어보기만/.test(bg)) continue;
    const parts = it.replace(/\([^)]*\)/g, ' ').split(/(?<=[.。,])\s|\n|→|—|;/).filter((x) => x.trim() && !drop.test(x));
    if (!parts.length && /입어|피팅|신어/.test(it)) continue; // 입어 보기만 하는 줄
    const txt = parts.join(' , ') || it;
    let kinds = KIND.filter(([, re]) => re.test(txt)).map(([n]) => n);
    if (!kinds.length) kinds = KIND.filter(([, re]) => re.test(it)).map(([n]) => n);
    if (kinds.some((k) => /데님 팬츠|슬랙스/.test(k))) kinds = kinds.filter((k) => k !== '바지');
    if (kinds.some((k) => /더비|첼시|로퍼/.test(k))) kinds = kinds.filter((k) => k !== '구두');
    if (!kinds.length) continue;
    const bsrc = String(r.brands ?? '').split(/→|제외/)[0].replace(/\([^)]*\)/g, ' ');
    const find = (t) => BR.filter((ns) => ns.some((n) => t.includes(n))).map((ns) => ns[0]);
    const brands = (find(bsrc).length ? find(bsrc) : find(pr + ' ' + it)).slice(0, 2);
    const m = bg.match(/([0-9]+)(?:\.[0-9]+)?\s*(?:만\s*(?:원)?)?\s*[~∼–-]\s*([0-9]+)(?:\.[0-9]+)?\s*만/) , m1 = bg.match(/([0-9]+(?:\.[0-9]+)?)\s*만/), m2 = bg.match(/([0-9]{1,3}(?:,[0-9]{3})+)/);
    const loose = /이상|이하일|조건/.test(bg) || (m && m[1] === '0') || (!m && m1 && Number(m1[1]) >= 100); // "200만 원 이상일 때만" 같은 조건은 가격이 아님
    const price = loose ? '남은 예산 안에서' : m ? `약 ${m[1]}~${m[2]}만 원` : m1 ? `약 ${Math.round(Number(m1[1]))}만 원` : m2 ? `약 ${Math.round(Number(m2[1].replace(/,/g, '')) / 10000)}만 원` : /남/.test(bg) ? '남은 예산 안에서' : '예산에 맞춰';
    const extra = loose || /못 정|때만|여유|남을 때|남으면|남은|선택|옵션/.test(pr + ' ' + bg + ' ' + it.slice(0, 20)) || /못 정했을 때|예산이? 남을 때만/.test(it);
    out.push(`${kinds.slice(0, 4).join(' · ')}${extra ? ' (예산이 남으면)' : ''} | ${price} | ${brands.join(', ')}`);
  }
  return out.slice(0, 7);
};

// 매장별로 적은 쇼핑 계획 (대표님 방식, 2026-12-03). "#"으로 시작하는 매장 줄이 있을 때만 이 모양으로 읽음. 없으면 null (예전 모양: 아이템 | 예산 | 브랜드)
//   # 매장 | 층 | 시간 | 구매 또는 피팅 | 여기서 할 일
//   종류 | 아이템 | 색 | 예상 가격 | 나에게 맞는 이유
//   > 갖고 계신 옷 활용 글
window.NK_SHOP_PLAN = (text) => {
  const L = String(text || '').split('\n').map((x) => x.trim()).filter(Boolean);
  if (!L.some((x) => x[0] === '#')) return null;
  const stops = [], notes = [];
  for (const x of L) {
    const c = x.replace(/^[#>]\s*/, '').split('|').map((y) => y.trim());
    if (x[0] === '#') stops.push({ store: c[0], floor: c[1] || '', time: c[2] || '', fit: /피팅/.test(c[3] || ''), goal: c[4] || '', items: [] });
    else if (x[0] === '>') notes.push(c.join(' | '));
    else if (stops.length) stops[stops.length - 1].items.push({ kind: c[0], name: c[1] || c[0], color: c[2] || '', price: c[3] || '', why: c[4] || '' });
  }
  return { stops, notes };
};
