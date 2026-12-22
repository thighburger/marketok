# 마케톡

마케팅을 잘 모르는 작은 가게 사장님과 직원을 위한 모바일 웹앱 프로토타입이에요.
대행사 없이도 마스코트 에이전트 "뿌뿌"와 대화하면서, 긴 글 대신 카드·버튼·차트를 눌러
타게팅 → 채널 추천 → 콘텐츠 제작 → 성과 측정을 단계별로 진행하고, 듀오링고처럼 하면서 배워요.

- 배포 주소: https://marketok-gold.vercel.app
- 형식: 빌드 과정 없는 단일 HTML 파일 (HTML·CSS·JavaScript)

## 주요 기능

- **온보딩**: 업종, 가게 이름, 고민, 마케팅 경험, 하루 목표를 탭으로 고르면 맞춤 4단계 플랜이 나와요.
- **에이전트 대화**: 에이전트의 답은 Google A2UI 형식 메시지(`surfaceUpdate`)로 만들어지고, 앱이 카드로 그려요. 사용자가 누른 버튼은 `userAction` 메시지로 돌아가요. 대화 화면 상단의 `{ } A2UI` 버튼으로 실제 JSON을 볼 수 있어요.
- **학습**: 단계마다 개념 카드와 확인 퀴즈, XP·연속 학습일, 개념 도감, 5문제 복습(틀린 문제 우선)이 있어요.
- **성과**: 예시 데이터로 만든 주간 리포트와, 대행사 리포트 숫자 4개를 넣으면 약한 지점과 물어볼 질문을 알려주는 해석기가 있어요.
- **디자인**: 밝은 iOS Liquid Glass 스타일(반투명 유리, 캡슐 버튼, 떠 있는 탭 바), 휴대폰 전체 화면·안전 영역 대응.

## 파일

| 파일 | 내용 |
| --- | --- |
| `index.html` | 앱 전체 (스타일, 화면, A2UI 렌더러, 에이전트 흐름) |
| `demo/index.html` | 발표용 시연 페이지(`/demo`). 왼쪽은 사장님 캐릭터, 오른쪽 아이폰 안에서 앱을 직접 눌러요 |
| `demo/app.html`, `demo/img/` | 시연용 앱과 사진. 정해진 데이터로만 움직여서 같은 순서로 누르면 같은 결과가 나와요 |
| `manifest.webmanifest` | 홈 화면에 추가했을 때 전체 화면 앱으로 열리게 하는 설정 |
| `sw.js` | 서비스 워커. 한 번 연 뒤에는 오프라인에서도 열리고, 새 배포는 온라인일 때 받아와요 |
| `icon.svg`, `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png` | 앱 아이콘 (iOS·Android) |

## 로컬에서 실행

```bash
python3 -m http.server 5178
```

브라우저에서 http://localhost:5178 을 열면 돼요.

## 배포 (Vercel)

이 저장소는 Vercel 프로젝트와 연결되어 있어서, `main` 브랜치에 푸시하면 자동으로 프로덕션에 배포돼요.
다른 브랜치에 푸시하면 미리보기 배포가 만들어져요.

직접 배포하고 싶을 때는:

```bash
npx vercel deploy --prod
```

## 시연 (`/demo`)

탐색 → 배우기 → AI와 만들기 → 말로 고치기 → 올리기 → 성과를 5분 안에 보여줘요. AI 작업과 성과 숫자는 미리 짠 연출이에요.

마지막 "올리기"는 `api/ig.js`와 `api/blog.js`로 카드뉴스와 블로그 글을 **실제 계정에 게시**해요. 인스타와 블로그 환경변수가 모두 필요하고, `POST_KEY`를 정해 두면 비밀번호를 물어요. 테스트: `node ig.test.js`, `node blog.test.js`

연결된 계정이 없거나 `/demo/?mock`으로 열면 아무것도 보내지 않고 올라가는 장면만 보여줘요. 리허설은 `/demo/?mock`으로 해요.

## 블로그 자동 발행 (Blogger)

`api/blog.js`가 앱에서 만든 글을 Blogger에 바로 공개 발행해요. 테스트: `node blog.test.js`

1. [Blogger](https://www.blogger.com)에서 블로그를 만들고, Google Cloud 프로젝트에서 Blogger API v3를 켜요.
2. Google Auth Platform에서 앱을 등록해요. 내 계정만 쓸 거면 [Personal 모드](https://console.cloud.google.com/auth/overview/personal)가 간단해요. External의 Testing 상태는 토큰이 7일 뒤 만료돼요.
3. Clients에서 Web application 클라이언트를 만들고 redirect URI에 `https://developers.google.com/oauthplayground`를 넣어요. secret은 만들 때 한 번만 보여요.
4. [OAuth Playground](https://developers.google.com/oauthplayground) 톱니바퀴에서 "Use your own OAuth credentials"를 켜고 Access type을 Offline으로 둔 뒤, `https://www.googleapis.com/auth/blogger` 권한으로 refresh token을 받아요.
5. 같은 화면에서 `GET https://www.googleapis.com/blogger/v3/users/self/blogs`를 호출하면 `id`가 블로그 ID예요.
6. Railway `marketok` 서비스의 Variables(Vercel에서 쓸 땐 Vercel 환경변수)에 `BLOGGER_BLOG_ID`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN`을 넣고 다시 배포해요.

`POST_KEY`가 없으면 앱 주소를 아는 누구나 발행할 수 있어요.

## 참고

- 성과 숫자는 모두 예시 데이터예요.
- Claude 아티팩트 안에서 열면 게시물 문구와 자유 질문 답변을 Claude가 만들고, 그 밖의 곳(Vercel 등)에서는 미리 써둔 템플릿 문구로 답해요.
- 진행 상황은 브라우저의 localStorage에 저장돼요.
