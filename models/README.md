# Tripo 3D 모델 적용 가이드

[Tripo 3D 스튜디오](https://studio.tripo3d.ai)에서 아래 프롬프트로 3D 모델을 생성한 뒤 **GLB 형식**으로 다운로드하세요.

## 적용 방법 2가지
1. **브라우저 즉시 테스트 (설치·배포 불필요)**: 사이트의 **「🧊 3D로 보는 기후 위기」** 섹션 하단 **Tripo 3D 모델 직접 만들기 & GLB 즉시 적용하기** 패널에서 `📦 GLB 즉시 적용` 버튼을 누르거나, `.glb` 파일을 3D 화면 위에 바로 드래그 앤 드롭하세요.
2. **영구 반영 (GitHub · Vercel 배포)**: 내려받은 `.glb` 파일을 이 `models/` 폴더에 아래 파일 이름으로 넣고 GitHub에 푸시하면 사이트가 자동으로 해당 Tripo 모델을 불러옵니다.

| 파일 이름 | 적용 장면 | Tripo 3D 추천 프롬프트 |
|---|---|---|
| `polar-bear.glb` | ❄️ 북극 | `cute low-poly polar bear standing on four legs, white fur, stylized game asset, clean topology` |
| `penguin.glb` | 🧊 남극 | `cute low-poly emperor penguin standing upright, black white yellow neck, stylized game asset` |
| `iceberg.glb` | 🧊 남극 (유실 빙산) | `low-poly tabular iceberg, flat top, white and light blue glacial ice, stylized diorama prop` |
| `glacier-mountain.glb` | 🏔️ 히말라야 | `low-poly rocky mountain range with central valley, bare gray stone, no snow, stylized diorama` |
| `coastal-city.glb` | 🌊 해안 도시 | `low-poly coastal city skyline buildings block on flat base, stylized diorama, clean geometry` |
| `pine-tree.glb` | 🔥 폭염·산불 숲 | `low-poly stylized pine tree with layered green foliage and brown trunk, game asset` |

## 제작 팁
- **Draco 압축 GLB 지원**: Tripo 3D에서 기본 또는 Draco 압축으로 내보낸 GLB 모두 자동 인식됩니다.
- **히말라야 산맥**: **눈이 없는 바위산**으로 생성하면 온도에 따라 사이트가 3D 설선 클리핑으로 만년설 후퇴·회복을 실시간 표현합니다.
- **권장 용량**: 웹 로딩 속도를 위해 모델 1개당 **5MB 이하(Low-poly 옵션)** 를 권장합니다.
- 모델의 크기·바닥 높이·그림자는 사이트가 자동으로 맞춥니다.
