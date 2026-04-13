# Craftity Method-Level Generation Design

**Date:** 2026-04-11
**Status:** Approved
**Scope:** Scene 파일을 메서드 단위로 개별 LLM 호출하여 생성, truncation을 구조적으로 제거

## Problem Statement

scaffold + continuation + service 위임을 모두 적용했지만, RPG급 GameScene이 여전히 1590줄로 생성됩니다. `finish_reason=max_tokens`로 truncation이 발생하고, continuation으로 이어붙여도 TSC 에러 35개가 남습니다.

근본 원인: **하나의 LLM 호출로 복잡한 파일을 통째로 생성하는 것 자체가 한계**입니다. 어떤 프롬프트 개선으로도 LLM output token 물리적 한계를 넘을 수 없습니다.

## Design: Method-Level Generation

### 핵심 아이디어

scene 파일을 **메서드 단위로 분해**하여 개별 LLM 호출합니다. 각 호출은 50-200줄이므로 truncation이 구조적으로 불가능합니다.

```
Before:
  LLM("GameScene 전체 생성") → 1590줄 (truncation)

After:
  LLM("GameScene.preload() 구현") → 30줄
  LLM("GameScene.create() 구현") → 150줄
  LLM("GameScene.update() 구현") → 80줄
  조립 → 300-460줄 (truncation 불가능)
```

### 적용 대상

**scene 파일만.** `src/scenes/*.ts` 경로이고 scaffold가 존재하는 경우에만 메서드별 생성. objects, services, foundations, entry는 기존 `generateSingleFile` 유지.

판단 기준: `filePath.startsWith("src/scenes/") && scaffold != null`

## Method-Level Generation Flow

### 1단계: 메서드 목록 추출

계약의 `publicMethods` 배열에서 직접 추출 (scaffold 텍스트 파싱 불필요):

```typescript
// 계약 데이터에서:
methods = [
  { name: "preload", params: "", returnType: "void" },
  { name: "create", params: "", returnType: "void" },
  { name: "update", params: "time: number, delta: number", returnType: "void" },
]
```

constructor는 scaffold가 이미 완성하므로 생성 대상에서 제외.

### 2단계: 순차 LLM 호출

각 메서드를 순차적으로 생성합니다. 이전 메서드의 결과가 다음 메서드의 컨텍스트에 포함되어 일관성 보장.

**각 호출에 제공하는 컨텍스트:**

```
[SCAFFOLD] — class 골격 (import + 프로퍼티 + service 인스턴스 + 빈 메서드 시그니처)
[TARGET METHOD] — 이번에 구현할 메서드: create()
[PREVIOUS METHODS] — 이미 생성된 메서드 본체 (preload 결과)
[PROJECT CONTRACTS] — 전체 인터페이스 계약
[FOUNDATION CODE] — types/index.ts + config/constants.ts
```

**LLM Human message:**

```
Implement the create() method for GameScene.

Return:
1. The complete method implementation (including signature)
2. Any private helper methods this method needs
3. Any private field declarations (e.g. private player!: Player)

Output format:
// --- FIELDS ---
private player!: Player;
private enemies!: Phaser.Physics.Arcade.Group;

// --- METHOD ---
create(): void {
  // implementation
}

// --- HELPERS ---
private setupColliders(): void {
  // implementation
}
```

### 3단계: 응답 파싱

LLM 응답을 3개 섹션으로 파싱:

| 섹션 | 구분자 | 용도 |
|------|--------|------|
| FIELDS | `// --- FIELDS ---` | class body 시작에 삽입 |
| METHOD | `// --- METHOD ---` | scaffold의 해당 TODO 메서드를 교체 |
| HELPERS | `// --- HELPERS ---` | class body 끝에 삽입 (closing `}` 전) |

FIELDS와 HELPERS는 선택적 (없을 수 있음).

### 4단계: scaffold 조립

```typescript
function assembleFile(
  scaffold: string,
  methodResults: MethodResult[]
): string {
  let code = scaffold

  // 1. 모든 FIELDS를 class body 시작에 삽입 (서비스 인스턴스 뒤)
  const allFields = methodResults.flatMap(r => r.fields).join("\n")
  code = insertAfterServiceInstances(code, allFields)

  // 2. 각 메서드의 TODO를 실제 구현으로 교체
  for (const result of methodResults) {
    code = replaceTodoMethod(code, result.methodName, result.methodBody)
  }

  // 3. 모든 HELPERS를 class closing brace 전에 삽입
  const allHelpers = methodResults.flatMap(r => r.helpers).join("\n\n")
  code = insertBeforeClosingBrace(code, allHelpers)

  // 4. 추가 import가 필요하면 파일 시작에 추가
  const additionalImports = methodResults.flatMap(r => r.additionalImports)
  code = prependImports(code, additionalImports)

  return code
}
```

### 5단계: TSC 검증

조립된 최종 파일을 기존 `validateAndFix`로 검증. 기존 파이프라인과 완전 호환.

## LLM 호출 예시 (GameScene)

### 호출 1: preload()

컨텍스트: scaffold + contracts + foundation
응답:
```
// --- METHOD ---
preload(): void {
  // Phaser 3 — no external images, geometric shapes only
}
```

### 호출 2: create()

컨텍스트: scaffold + contracts + foundation + preload 결과
응답:
```
// --- FIELDS ---
private heroPanel!: HeroPanel;
private dungeonPanel!: DungeonPanel;
private battleStarted: boolean = false;

// --- METHOD ---
create(): void {
  this.add.rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, COLOR_DEEP_NAVY);
  this.heroPanel = new HeroPanel(this, 0, UI_TOP_BAR_HEIGHT);
  this.dungeonPanel = new DungeonPanel(this, 0, UI_TOP_BAR_HEIGHT);
  this.battleService.initialize(this.heroService.getActiveParty());
  this.setupEventListeners();
  this.scene.launch('UIScene');
}

// --- HELPERS ---
private setupEventListeners(): void {
  this.events.on('start-battle', () => {
    this.battleStarted = true;
  });
}
```

### 호출 3: update()

컨텍스트: scaffold + contracts + foundation + preload + create 결과 (필드 + 메서드 + helper 포함)
응답:
```
// --- METHOD ---
update(time: number, delta: number): void {
  if (!this.battleStarted) return;
  const result = this.battleService.tick(delta);
  if (result.waveCleared) {
    this.dungeonPanel.showWaveClear(result.wave);
  }
}
```

## 예상 크기

| 메서드 | 예상 줄 수 | truncation 위험 |
|--------|----------|---------------|
| preload() | 10-30줄 | 없음 |
| create() + fields + helpers | 100-200줄 | 없음 |
| update() + helpers | 50-100줄 | 없음 |
| **조립 후 전체** | **200-400줄** | **구조적으로 불가능** |

현재 1590줄 → 400줄 이하. **truncation이 구조적으로 제거됩니다.**

## 구현 위치

### 새 함수: `generateFileByMethods`

`src/utils/generate-file.utils.ts`에 추가. `generateSingleFile`과 동일한 `GeneratedFile`을 반환.

```typescript
interface MethodResult {
  methodName: string
  fields: string[]          // private field 선언들
  methodBody: string        // 메서드 시그니처 + 본체
  helpers: string[]         // private helper 메서드들
  additionalImports: string[] // 추가 import문들
}

async function generateFileByMethods(
  model: LlmModel,
  filePath: string,
  description: string,
  scaffold: string,
  methods: { name: string; params: string; returnType: string }[],
  contracts: GeneratedFile[],
  foundationFiles: GeneratedFile[],
  samePhaseFiles?: GeneratedFile[],
  hasServices?: boolean
): Promise<GeneratedFile>
```

### `generate-scenes` 노드 변경

scene 파일 생성 시:
```typescript
if (scaffold) {
  // 메서드별 생성
  file = await generateFileByMethods(model, path, desc, scaffold, methods, contracts, foundations, ...)
} else {
  // 기존 방식
  file = await generateSingleFile(model, path, desc, deps, assetManifest, phase)
}
```

## 파싱 전략

LLM 응답에서 `// --- FIELDS ---`, `// --- METHOD ---`, `// --- HELPERS ---` 구분자를 찾아 분리.

구분자가 없으면 전체를 METHOD로 처리 (backward compatible).

파싱 실패 시 전체 응답을 하나의 메서드 본체로 취급하고 TSC에서 에러 잡기.

## Success Criteria

1. GameScene이 500줄 이하로 생성
2. 각 LLM 호출이 200줄 이하 (truncation 불가능)
3. TSC 에러 0-5개 (기존 35개 대비)
4. 단순한 게임(메서드 3개 이하)에서도 정상 동작
5. 기존 테스트 전체 통과
