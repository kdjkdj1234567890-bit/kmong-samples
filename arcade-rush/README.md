# ARCADE RUSH

60초 서바이벌 네온 아케이드 · Canvas 2D + Web Audio, 외부 에셋 0개

- 게임: `index.html` (+ `css/`, `js/`)
- 배포: https://kdjkdj1234567890-bit.github.io/kmong-samples/arcade-rush/
- itch.io 빌드: `downloads/1205/arcade_rush_itchio_build.zip`

## 무엇을 하는 게임인가

드래그(모바일) 또는 WASD(PC)로 움직이고, 공격은 자동입니다. 60초 동안 몰려오는 적을 버티면 생존, 45초에 보스가 나옵니다. 스페이스·버튼으로 대시(무적 0.34초, 쿨 1.4초)를 써서 위기를 넘깁니다. 처치하면 경험치가 떨어지고, 레벨업마다 강화 3개 중 1개를 고릅니다. 콤보는 2.5초 안에 이어야 유지되고 4킬마다 배수가 0.5씩 올라 최대 5배입니다.

## 구성

| 파일 | 역할 |
|---|---|
| `js/core.js` | 순수 규칙 — 적 정의, 웨이브 표, 강화 10종, 콤보·점수·XP 계산 (DOM 없음, Node 테스트 대상) |
| `js/game.js` | 엔진 — 스폰, 충돌, 대시, 파티클, 화면 흔들림, 히트스톱, 렌더 |
| `js/audio.js` | Web Audio 신시사이저 — SFX 12종 + 32스텝 음악 시퀀서(강도 3단계) + AnalyserNode |
| `js/ui.js` 없음 | UI는 `main.js`가 담당 |
| `js/i18n.js` | 한국어·영어 문자열 |
| `js/storage.js` | localStorage 저장(최고점, 누적 킬, 스킨, 설정) |
| `tests/core.test.mjs` | 단위 테스트 18건 (node --test) |
| `tests/e2e.py` | Playwright 검증 36건 (데스크톱·모바일·오디오·저장·콘솔 에러) |

## 실행

```bash
python3 -m http.server 8080     # 이 폴더에서
# http://localhost:8080
```

ES 모듈을 쓰므로 `file://`로는 열리지 않습니다. itch.io·GitHub Pages처럼 HTTP로 올리면 그대로 동작합니다.

## 테스트

```bash
node --test tests/*.test.mjs          # 18/18
python3 tests/e2e.py                  # 36/36 (Playwright, 크로미움)
```

`tests/e2e.py`는 스스로 `127.0.0.1:8771`에 정적 서버를 띄우고, 데스크톱 1280×800과 아이폰 390×844 두 뷰포트에서 메뉴 → 플레이 → 드래그 → 자동 사격 → 처치 → 레벨업 → 일시정지 → 결과 → 새로고침까지 실제 입력으로 확인합니다. 오디오는 AnalyserNode RMS(최대 0.077)로 실제 신호가 나가는지 확인합니다.

## 수익화 메모

- 광고·결제·외부 요청이 전혀 없어 CrazyGames Basic Launch의 기술 요건(초기 50MB 이하, 1500파일 이하)을 그대로 만족합니다
- 포털별 조건과 수익 구조는 `marketing/portals.md`에 원문 기준으로 정리했습니다
- itch.io 업로드용 zip은 루트에 `index.html`이 오도록 패키징했습니다

## 특징

- 외부 에셋 0개: 폰트(Google Fonts)만 CDN, 실패해도 시스템 폰트로 떨어짐
- DPR 대응(최대 2배), 리사이즈 시 플레이어 위치 보정
- `prefers-reduced-motion`에서 메뉴 그리드·배너 애니메이션 정지
- 일시정지: ESC/P, 소리: M, 강화 선택: 1·2·3
- 저장은 localStorage만 사용, 서버 없음
