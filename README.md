# PhotoCabin v3 — iPad GitHub Pages

## 이번 수정

### 1) 촬영 화면
- 전면 카메라는 계속 전체 화면으로 표시됩니다.
- 세로 3:4 촬영 가이드를 화면의 약 96%까지 키웠습니다.
- 촬영 버튼은 흰색 실선 버튼 대신 반투명 원형 버튼으로 변경했습니다.
- 각 사진은 기존과 동일하게 900×1200px(가로:세로 3:4)로 저장됩니다.
- 촬영 버튼을 누른 뒤 5초 카운트다운 후 1장씩, 총 8장을 촬영합니다.

### 2) 첨부 프레임의 정확한 사진 위치
첨부한 프레임은 1200×1800px입니다.
사진 4칸의 실제 위치를 이미지에서 측정하여 그대로 적용했습니다.

- 1번: x=43, y=160, width=532, height=628
- 2번: x=625, y=160, width=532, height=628
- 3번: x=43, y=825, width=532, height=628
- 4번: x=625, y=825, width=532, height=628

촬영 원본은 3:4 세로 사진이며, 결과를 만들 때 위 사각형을 꽉 채우도록 중앙 크롭됩니다.

### 3) 프레임 10개
아래 10개 파일을 사용합니다.

- frames/frame1.jpg
- frames/frame2.jpg
- frames/frame3.jpg
- frames/frame4.jpg
- frames/frame5.jpg
- frames/frame6.jpg
- frames/frame7.jpg
- frames/frame8.jpg
- frames/frame9.jpg
- frames/frame10.jpg

`frame1.jpg`에는 이번에 첨부한 실제 프레임을 넣었습니다.
`frame2.jpg`~`frame10.jpg`는 교체용 임시 이미지입니다.

실제 프레임 10장을 GitHub에 올릴 때는 파일명을 위와 정확히 맞춰서 교체하면 됩니다.
모든 프레임을 1200×1800px로 만드는 것을 권장합니다.

## 프레임 선택 화면
단순 프레임 이미지만 보여주는 것이 아니라,
사진 선택 단계에서 고른 4장의 사진을 각 프레임에 실제로 합성한 작은 미리보기를 10개 보여줍니다.
따라서 최종 결과를 눈으로 비교하면서 프레임을 선택할 수 있습니다.

## GitHub 업데이트
ZIP을 풀고 저장소 최상위에 파일을 덮어쓴 뒤 Commit changes 하면 됩니다.
특히 `frames` 폴더에는 frame1.jpg~frame10.jpg 10개가 모두 있어야 합니다.

GitHub Pages 주소는 기존 주소 그대로 유지됩니다.
