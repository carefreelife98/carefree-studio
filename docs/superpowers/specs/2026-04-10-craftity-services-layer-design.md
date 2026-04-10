# Craftity Services Layer Design

**Date:** 2026-04-10
**Status:** Approved
**Scope:** `generate-services` 노드 추가 + design-structure 프롬프트 개선으로 GameScene truncation을 구조적으로 해결

## Problem Statement

복잡한 PRD(방치형 RPG 등)에서 GameScene이 1500줄+로 커져 LLM max output token을 초과하고, 코드가 중간에 잘려 70개 TSC 에러가 발생합니다.

근본 원인: `design-structure`가 오브젝트를 시각적/물리적 엔티티(UI 컴포넌트)로만 설계하고, 게임 로직(전투, 상태 관리, 보상 계산 등)을 담당하는 모듈이 없습니다. 이 로직이 전부 GameScene에 몰아넣어져 파일이 비대해집니다.

## Design Overview

`ProjectDesign`에 `services[]` 필드를 추가합니다. Services는 Phaser와 무관한 **순수 TypeScript 클래스**로, 비즈니스 로직을 캡슐화합니다.

새 `generate-services` 노드가 foundations 이후, objects 이전에 실행되어 service 클래스를 생성합니다. GameScene은 services를 import해서 조합하는 얇은 레이어가 됩니다.

### Phaser 공식 패턴과의 일치

Phaser 3 공식 권장: "렌더링/물리는 Scene과 GameObject가 담당, 비즈니스 로직은 plain class로 분리, Phaser Registry로 공유." 이 설계는 이 패턴을 따릅니다.

### Graph Topology (변경 후)

```
parse-prd → design-structure → setup-assets → generate-contracts →
generate-foundations → generate-services → generate-objects → generate-scenes → generate-entry → finalize
```

## Section 1: `ProjectDesign` 타입 확장

### ServiceDesign 인터페이스 (shared 패키지)

```typescript
interface ServiceDesign {
  name: string          // PascalCase 클래스 이름 (예: BattleManager)
  fileName: string      // 파일 경로 (예: src/services/BattleManager.ts)
  description: string   // 역할 설명
  publicInterface: string // public 메서드 요약
}
```

### ProjectDesign 확장

```typescript
interface ProjectDesign {
  scenes: SceneDesign[]
  objects: ObjectDesign[]
  services: ServiceDesign[]     // ← 추가
  typeDefinitions: string
  configConstants: string
}
```

## Section 2: design-structure 프롬프트 개선

`DESIGN_STRUCTURE_PROMPT`에 두 가지 규칙을 추가합니다:

### Service 분리 규칙

```
## Service Layer 설계

렌더링/물리와 무관한 순수 비즈니스 로직은 반드시 Service로 분리하세요.
Service는 Phaser를 import하지 않는 순수 TypeScript 클래스입니다.

Service 후보:
- 전투 계산 로직 (데미지, 크리티컬, 속성 상성)
- 게임 상태 관리 (자원, 레벨, 진행도)
- 보상/경제 계산 (오프라인 보상, 드롭률)
- 진행 시스템 (던전 진행, 전직 조건)

Service가 아닌 것 (→ Object로 분류):
- 화면에 표시되는 모든 것 (HUD, 패널, 모달)
- 물리 엔티티 (플레이어, 적, 투사체)
- 입력 처리가 필요한 UI 컴포넌트

단순한 게임(오브젝트 3개 이하)은 Service 없이 GameScene에 직접 구현 가능합니다.
services: [] (빈 배열)로 설정하세요.
```

### Scene 분리 규칙

```
## Scene 분리 규칙

오브젝트가 5개 이상인 복잡한 게임은 UIScene을 추가로 설계하세요:
- GameScene: 전투, 물리, 핵심 게임 루프만 담당
- UIScene: HUD, 탭, 모달 등 UI 오브젝트를 this.scene.launch()로 병렬 실행

GameScene은 services를 조합하고 update() 루프를 실행하는 얇은 레이어여야 합니다.
200-300줄을 초과하면 안 됩니다.
```

## Section 3: `generate-services` 노드

### 입출력

```typescript
interface GenerateServicesInput {
  design: ProjectDesign
  assets: AssetManifest
  foundationFiles: GeneratedFile[]
  contracts: GeneratedFile[]
}

interface GenerateServicesOutput {
  files: GeneratedFile[]
  validation: ValidationResult
}
```

### 동작

1. `design.services`가 빈 배열이면 즉시 `{ files: [], validation: { passed: true, ... } }` 반환 (스킵)
2. contracts + foundationFiles를 dependencies로 전달
3. 각 service에 대해 `generateSingleFile()` 호출 (parallel)
4. `validateAndFix()`로 누적 검증 (foundations + services)
5. 기존 노드 패턴과 동일

### Service는 Phaser 의존성 없음

Service 파일의 프롬프트에 추가 제약:

```
이 파일은 순수 TypeScript 클래스입니다.
Phaser를 import하지 마세요.
src/types/index.ts의 타입만 import하세요.
```

이 제약으로 Phaser API 오용 에러가 원천 차단됩니다.

## Section 4: 계약 시스템 확장

### contracts에 service 계약 추가

`generate-contracts` 노드가 service 파일의 `.d.ts`도 생성합니다. `contracts/prompt.ts`에 service 파일 목록 추가:

```
- src/services/BattleManager.d.ts (kind: class, NO extends — plain TS class)
- src/services/StateManager.d.ts (kind: class, NO extends — plain TS class)
```

### Zod 스키마 변경 불필요

`ClassContractSchema`의 `extends`는 이미 optional입니다. service 계약은 `extends` 없는 class 계약이므로 기존 스키마로 충분합니다.

단, `VALID_PHASER_BASES` 검증에 걸리지 않는지 확인:

```typescript
.refine((data) => {
  for (const file of data.files) {
    if (file.kind === "class" && file.extends) {  // extends가 없으면 이 블록 스킵
      if (!VALID_PHASER_BASES.has(file.extends)) return false
    }
  }
  return true
})
```

`extends`가 `undefined`이면 검증 블록이 스킵됩니다. 변경 불필요 확인.

## Section 5: Graph State 변경

### CraftityAnnotation 추가 필드

```typescript
serviceFiles: Annotation<GeneratedFile[]>,
serviceValidation: Annotation<ValidationResult>,
```

### 엣지 변경

```
기존: generate-foundations → generate-objects
변경: generate-foundations → generate-services → generate-objects
```

### downstream 노드의 previousFiles 업데이트

- `generate-objects`: `foundationFiles + serviceFiles`를 allPreviousFiles로 전달
- `generate-scenes`: `foundationFiles + serviceFiles + objectFiles`를 previousFiles로 전달
- `generate-entry`: `foundationFiles + serviceFiles + objectFiles + sceneFiles`를 previousFiles로 전달

## Section 6: 기대 효과

### 파일 크기 예측 (방치형 RPG 기준)

| 파일 | Before | After |
|------|--------|-------|
| GameScene.ts | 1500줄 (truncation) | ~200줄 |
| UIScene.ts | 없음 | ~200줄 (새로 추가) |
| services/*.ts | 없음 | 3-5개 × ~100줄 |
| objects/*.ts | ~100줄 | ~100줄 (변화 없음) |

모든 파일이 LLM 1회 출력 범위 내. **Truncation 불가능.**

### 단순한 게임 (예: 핑퐁 게임)

```
services: []  → generate-services 스킵
scenes: [BootScene, MenuScene, GameScene]  → 기존과 동일
objects: [Ball, Paddle]  → 기존과 동일
```

변화 없음. 추가 오버헤드 없음.

## Success Criteria

1. 방치형 RPG급 복잡한 PRD에서 GameScene이 300줄 이하
2. 모든 파일이 truncation 없이 생성 완료
3. TSC 에러 0-5개 (기존 70개 대비)
4. 단순한 게임에서 기존 동작과 동일 (services 스킵)
5. 전체 생성 시간 증가 < 1분 (services 생성 + 검증)

## NodeCompleteSummary

```typescript
  | { kind: "generate-services"; fileCount: number; passed: boolean }
```
