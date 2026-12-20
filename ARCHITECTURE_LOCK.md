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

## 보안 표준

- 모든 응답에 Content-Security-Policy, Strict-Transport-Security, X-Content-Type-Options(`nosniff`), Referrer-Policy(`strict-origin-when-cross-origin`), Permissions-Policy를 유지한다.
- 스크립트·프레임·이미지는 사이트 자신과 YouTube(`youtube.com`, `youtube-nocookie.com`, `ytimg.com`, `yt3.ggpht.com`), Google Fonts, Pretendard CDN만 허용한다.
- 클라이언트 코드에 비밀 키나 `console.log` 디버그 출력을 두지 않는다.

## 성능 표준

- 목록은 처음 40개만 그리고, 스크롤이 하단 감지 지점에 닿을 때만 24개씩 더 그린다.
- 카드 썸네일은 `loading="lazy"`와 `decoding="async"`를 유지한다.
- PC `Gallery`와 모바일 `MobileView`는 동적 분할로 불러온다.
