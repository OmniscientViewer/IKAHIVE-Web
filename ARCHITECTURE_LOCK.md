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
- 루트 헤드 최상단에 YouTube 재생·썸네일 서버(`youtube-nocookie.com`, `youtube.com`, `i.ytimg.com`, `ytimg.com`, `googlevideo.com`)의 `preconnect`와 `dns-prefetch`를 둔다.
- 플레이어를 닫거나 다른 영상으로 넘길 때 이전 YouTube iframe `src`를 비운 뒤 제거해 백그라운드 스트림과 메모리를 즉시 회수한다.
- YouTube 임베드에는 `iv_load_policy=3`과 `playsinline=1`을 유지한다.
- 동영상·쇼츠 카드에는 `content-visibility: auto`와 `contain-intrinsic-size: 280px`를 적용한다.

## 재생 표준

- PC와 모바일에서 Contents, Live, Shorts 목록 썸네일을 누르면 플레이어가 열리는 즉시 `autoplay=1`로 재생한다.
- 쇼츠 전용 커스텀 썸네일 대기 화면과 두 번째 재생 클릭은 두지 않는다.
- 재생 시작 후 1.5초 동안 입력이 없으면 iframe 포커스를 해제하고 오버레이를 숨긴다.
- 쇼츠가 끝나면 반복 재생하거나 다음 영상으로 넘기지 않고 정지한다. 일반 동영상 종료 동작은 기존 규칙을 유지한다.

## 댓글 표준

- PC와 모바일 댓글은 닉네임·비밀번호 입력 없이, 영상마다 `익명1`, `익명2`, `익명3` 순서로 자동 번호를 붙인다.
- 입력은 최대 300자 한 줄 입력창과 등록 버튼만 두고, Enter로 등록한다.
- 같은 세션 작성자가 같은 영상에 다시 쓰면 같은 익명 번호를 유지하고, 본인 댓글 옆에 작은 `✕` 삭제 버튼을 둔다.
- 쇼츠 플레이어에서는 댓글 창을 평소에 숨겨 영상 캔버스를 가리지 않는다. 우측 세로 액션 바의 좋아요 바로 아래 말풍선 댓글 버튼(댓글 수 배지)을 눌렀을 때만 연다.
- PC 쇼츠 댓글은 영상 오른쪽의 세로 유리 서랍(`w-80`, 영상과 같은 높이, 상단 `댓글 N개 · ✕ 닫기`, 스크롤 목록, 하단 입력창)으로 열고, 영상을 가리지 않는다.
- 모바일 쇼츠 댓글은 영상을 덮지 않고 영상 아래 슬림 유리 패널로 열며, `⋮` 상세 설명 서랍과 동시에 열리지 않는다.
- 일반 동영상(Contents · Live)은 16:9 프레임과 그 아래 슬림 메타 박스 비율을 유지한 채, 메타 바로 밑에 댓글 수, 1줄 입력창, 슬림 목록을 둔다.

## 과거 재생목록

- 기존 8대 Contents 분류값은 바꾸지 않는다. PC 컨텐츠 분류 줄과 모바일 필터의 8대 카테고리 뒤에 `과거` 탭만 추가한다.
- `과거`를 고르면 바로 아래 유리 캡슐 6개(`안유진(IZ*ONE)`, `장원영(IZ*ONE)`, `가을(데뷔 전)`, `레이(데뷔 전)`, `리즈(데뷔 전)`, `이서(데뷔 전)`)가 고정되고, 멤버를 바꿔도 그 줄은 유지된다.
- 2021.11.30 이전 영상과 프듀48·IZ*ONE·프리데뷔 맥락 영상은 출연 멤버 기준으로 위 6개 재생목록에 자동 배정한다. 두 멤버가 함께 나온 영상은 양쪽 탭에서 모두 보인다.
- 안유진·장원영 과거 키워드는 영문 `IZ*ONE`으로 통일하고, 가을·레이·리즈·이서의 데뷔 전 키워드는 `이름(데뷔 전)`으로 검색과 플레이어 태그에 쓴다.
