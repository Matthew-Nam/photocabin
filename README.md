# PhotoCabin for iPad (PWA)

Mac 없이 iPad Safari에서 실행하고 홈 화면에 설치할 수 있는 PhotoCabin 버전입니다.

## 구현 내용

- 전면 카메라 사용
- 버튼 한 번으로 3초 카운트다운 × 4장 연속 촬영
- 모든 사진을 **세로 3:4 (가로:세로)** 로 중앙 크롭
- 4장을 2×2 콜라주로 합성
- 사용자가 사진 보관함에서 프레임 **배경 이미지** 선택
- 선택 사항으로 **전경 PNG**를 사진 위에 덮기
- iPad 공유 시트로 사진 저장/공유
- 홈 화면 설치(PWA)

## MomentoBooth 활용 방식

MomentoBooth의 Multi-capture와 collage template의 background/foreground 개념을 PhotoCabin용으로 단순화했습니다.
원본 MomentoBooth 프로젝트 자체는 Flutter + Rust 기반 데스크톱 앱이며 README상 Windows/Linux/macOS가 지원 대상이므로 iPad에서 그대로 실행하지 않습니다.

원본: https://github.com/momentobooth/momentobooth
라이선스: MPL-2.0

이 PhotoCabin PWA는 원본 소스 코드를 복사하지 않고 기능 구조를 참고해 새로 작성한 구현입니다.

## iPad에서 실행하려면

카메라 API 때문에 **HTTPS 주소**가 필요합니다. 가장 쉬운 방법은 GitHub Pages입니다.

1. GitHub에서 새 repository를 만듭니다. 예: `photocabin`
2. 이 ZIP 안의 파일들을 repository 최상위에 업로드합니다.
3. GitHub repository → Settings → Pages
4. Build and deployment에서 `Deploy from a branch`
5. Branch를 `main` / `(root)`로 지정하고 Save
6. 생성된 `https://사용자명.github.io/photocabin/` 주소를 iPad Safari에서 엽니다.
7. `카메라 켜기` → 카메라 권한 허용
8. Safari 공유 버튼 → **홈 화면에 추가**

## 프레임 제작 팁

- 배경: JPG/PNG 모두 가능하며 캔버스 전체 뒤에 깔립니다.
- 전경: 투명 PNG 권장. 사진 위에 로고, 테두리, 장식을 올릴 때 사용합니다.
- 완성 캔버스: 1200 × 1800 px
- 각 사진 슬롯: 정확히 3:4 세로 비율, 2×2 배치

사진 슬롯의 위치/여백은 `app.js`의 `compose()` 함수에서 조정할 수 있습니다.
