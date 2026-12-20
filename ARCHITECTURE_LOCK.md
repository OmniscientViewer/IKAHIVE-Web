# ARCHITECTURE LOCK

이 문서에 적힌 규격은 잠금 상태다. 이후 수정에서도 그대로 유지한다.

## 데이터와 테마

- 아카이브 데이터 총량은 **5,675개**다. 기존 기록은 유지하고, 새로 수집된 영상만 중복 없이 더한다.
- 배경 테마는 트와일라잇 코스믹 `#11131F`다.
- 로고 호버의 빛 줄기 애니메이션은 **0.5초**(`logo-twilight-shimmer 500ms`)다.

## 홈 버튼 터치·클릭 잔상 금지

PC와 모바일의 메인 상단 `IKAHIVE` 제목 로고, 그리고 플레이어 좌측 상단 `IKAHIVE` 둥근 홈 버튼은 마우스 클릭이나 손가락 터치 때 어두운 그림자, 회색 터치 음영 박스, 포커스 링이 생기면 안 된다.

해당 요소에는 아래 속성을 유지한다.

- `focus:outline-none`
- `focus:ring-0`
- `active:shadow-none`
- `shadow-none`
- `[-webkit-tap-highlight-color:transparent]`
- `select-none`

클릭·터치 직후에도 회색 잔상이나 그림자 박스가 남지 않아야 한다.
