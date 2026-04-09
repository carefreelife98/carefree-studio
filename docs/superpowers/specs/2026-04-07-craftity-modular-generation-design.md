# Craftity Modular Generation Design

**Date:** 2026-04-07  
**Status:** Approved  
**Scope:** Refactor monolithic code generation pipeline into phase-based nodes with independent validation and error recovery

## Executive Summary

Current Craftity `generate-files` node generates all Phaser 3 game code in a single monolithic operation. This creates cascading failures: if one phase has validation errors, all downstream context is corrupted. The redesign splits generation into 4 domain-specific nodes (`generate-foundations`, `generate-objects`, `generate-scenes`, `generate-entry`) with cumulative AST validation and file-level error recovery. Each node regenerates independently if validation fails, without affecting other phases.

## Problem Statement

**Current Behavior:**
- Single `generate-files` node: 4 phases (foundations → objects → scenes → entry) run sequentially in one process
- Validation: All files validated together in separate `ast-validate` node after generation completes
- Failure mode: If BootScene has syntax error, MenuScene and GameScene inherit wrong context and fail validation together
- Recovery: No per-phase recovery; entire generation must retry from scratch

**Why This Fails:**
1. Context corruption (error in Phase 2 corrupts context for Phase 3)
2. Blame diffusion (can't tell which phase introduced the error)
3. Broad retry scope (regenerate entire graph or retry from parse-prd)
4. No isolation (one bad file can invalidate 50+ generated files)

## Design: Phase-Based Nodes with Cumulative Validation

### Node Structure

Replace `generate-files` (257 lines, 4 phases) + `ast-validate` with 4 domain nodes:

| Node | Phase | Input | Output | Validates |
|------|-------|-------|--------|-----------|
| `generate-foundations` | 1 | design-structure output | TypeScript types, config file | Phase 1 only |
| `generate-objects` | 2 | Phase 1 files as context | Game object classes | Phase 1 + Phase 2 |
| `generate-scenes` | 3 | Phase 1+2 files as context | Scene classes (3× parallel) | Phase 1 + Phase 2 + Phase 3 |
| `generate-entry` | 4 | Phase 1+2+3 files as context | main.ts entry point | All phases |

**Key Differences:**
- Each node is responsible for one semantic domain (type system, objects, scenes, entry)
- Validation is **cumulative**: each node validates all previous phases + itself
- Validation happens **inside** each node, not in a separate step
- If validation fails, the node's regeneration loop handles recovery

### State Flow

```
StateGraph Annotation:
  type: {
    prdMarkdown: string
    design: DesignStructure
    assets: AssetSetup
    foundationFiles: FileContent[] | null       // Phase 1 output
    objectFiles: FileContent[] | null           // Phase 2 output
    sceneFiles: FileContent[] | null            // Phase 3 output
    entryFile: FileContent | null               // Phase 4 output
    generationEvents: CraftityEvent[]
    errorHistory: { phase: number; error: string; attemptCount: number }[]
  }

Flow:
  parse-prd → design-structure → setup-assets → 
  generate-foundations (Phase 1) →
  generate-objects (Phase 2) →
  generate-scenes (Phase 3) →
  generate-entry (Phase 4) →
  finalize
```

### Validation Strategy: Cumulative AST

**Philosophy:** Validate as we build. Each node validates "what we've built so far" to catch context corruption early.

**Implementation:**
1. Each node inherits `AstValidateNode` as a utility class (not a graph node)
2. Each generate node calls `validate(allFilesGeneratedSoFar)` before returning
3. Validation checks:
   - Syntax correctness (TypeScript parse)
   - Type compatibility (Phase 2 can reference Phase 1 types)
   - Scene inheritance (Phase 3 extends Phase 1+2 base classes)
   - Main entry (Phase 4 imports all previous phases)

**Example (Phase 2 node):**
```typescript
async process(state: CraftityState) {
  const files = await generateObjects(state.foundationFiles, state.design, llm);
  
  // Cumulative validation: validate Phase 1 + Phase 2 together
  const allFiles = [...state.foundationFiles, ...files];
  const astValidator = new AstValidateNode();
  const validationResult = await astValidator.validate(allFiles);
  
  if (!validationResult.isValid) {
    // Regeneration loop below
  }
  
  return { ...state, objectFiles: files };
}
```

### Error Recovery Loop

**Strategy:** Escalating scope. Try the smallest fix first.

```
┌─────────────────────────────┐
│ Generation + Validation     │ (input context from previous phase)
└──────────┬──────────────────┘
           │ Validation fails
           ▼
┌─────────────────────────────┐
│ File-Level Fix              │ (attempt 1)
│ - Re-prompt with error      │
│ - Regenerate only bad file  │
│ - Validate file in isolation│
└──────────┬──────────────────┘
           │ Still fails / attempt 1/2
           ▼
┌─────────────────────────────┐
│ File-Level Fix              │ (attempt 2)
│ - Adjust prompt with more   │
│   error context             │
│ - Regenerate bad file       │
│ - Validate in isolation     │
└──────────┬──────────────────┘
           │ Still fails / attempt 2/2
           ▼
┌─────────────────────────────┐
│ Phase-Level Regeneration    │ (attempt 1)
│ - Include error in context  │
│ - Regenerate entire phase   │
│ - Cumulative validation     │
└──────────┬──────────────────┘
           │ Still fails / attempt 1/1
           ▼
┌─────────────────────────────┐
│ Partial Result + Error      │
│ - Return what succeeded     │
│ - Mark phase as incomplete  │
│ - Emit error event          │
└─────────────────────────────┘
```

**Implementation Details:**

- **File-level fix**: Given a single file that failed validation, re-prompt: `"File '{name}' failed validation: {error}. Regenerate this file only, fixing the error."` Max 2 attempts.
- **Phase-level regeneration**: Include cumulative errors: `"Phase failed validation. Previous errors: {error1}, {error2}. Regenerate entire phase with these fixes in mind."` Max 1 attempt.
- **Partial result**: If phase regeneration fails, return incomplete state (e.g., `foundationFiles: null` or `objectFiles: null`) and emit error event. Downstream nodes handle null gracefully (skip or error).

### AST Validation Reuse

`AstValidateNode` becomes a utility class, not a graph node:

```typescript
// craftity-core/src/utils/ast-validate.utils.ts
export class AstValidateNode {
  async validate(files: FileContent[]): Promise<ValidationResult> {
    // Syntax check, type compatibility, imports
  }
  
  async validateFile(file: FileContent): Promise<ValidationResult> {
    // Single file validation (for file-level recovery)
  }
}
```

Each generate node instantiates and uses it internally:
```typescript
const validator = new AstValidateNode();
const result = await validator.validate([...state.phase1, ...newFiles]);
```

**Remove from graph:** Delete `ast-validate.node.ts` as a graph node. Graph becomes 6 nodes instead of 8.

### Graph Topology

```
parse-prd (1 node)
    ↓
design-structure (1 node)
    ↓
setup-assets (1 node)
    ↓
generate-foundations (1 node, Phase 1)
    ↓
generate-objects (1 node, Phase 2)
    ↓
generate-scenes (1 node, Phase 3)
    ↓
generate-entry (1 node, Phase 4)
    ↓
finalize (1 node)
```

Linear topology (no branching). Each generate node is a sequential gate: Phase N must pass validation before Phase N+1 starts.

## Implementation Approach

### Phase 1: Extract Foundations Generation
- Create `generate-foundations.node.ts` (current `generate-files` foundations phase)
- Integrate `AstValidateNode.validate()` for Phase 1 validation
- Implement file-level fix loop (2 attempts max)
- Implement phase regeneration loop (1 attempt max)
- Test with existing test suites

### Phase 2: Extract Objects Generation
- Create `generate-objects.node.ts`
- Accept Phase 1 context (files + AST)
- Cumulative validation (Phase 1 + Phase 2)
- Same error recovery strategy

### Phase 3: Extract Scenes Generation
- Create `generate-scenes.node.ts`
- Parallel scene generation (BootScene, MenuScene, GameScene in parallel, then validate together)
- Cumulative validation (Phase 1 + Phase 2 + Phase 3)
- Same error recovery strategy

### Phase 4: Extract Entry Generation
- Create `generate-entry.node.ts`
- Single main.ts generation
- Full validation (all phases)
- Same error recovery strategy

### Phase 5: Extract Validation Utility
- Move `ast-validate.node.ts` logic to `AstValidateNode` class in `utils/ast-validate.utils.ts`
- Update all generate nodes to use the class internally
- Remove `ast-validate.node.ts` from graph

### Phase 6: Update Graph
- Register 4 new nodes, remove `generate-files` + `ast-validate`
- Wire state flow (foundationFiles → objectFiles → sceneFiles → entryFile)
- Update CraftityEvent emission to track phase

## Benefits

| Benefit | Current | Proposed |
|---------|---------|----------|
| **Context isolation** | Phases share mutable context string | Each phase reads immutable Phase N-1 output |
| **Failure diagnosis** | "Generation failed" (unclear phase) | "Phase 2 failed: object syntax" (exact) |
| **Error recovery scope** | Entire graph retry | Single phase retry with context |
| **Validation timing** | Post-generation (broad) | Per-phase (incremental) |
| **Code maintainability** | 257-line monolith | 4× ~60-line focused nodes + utility |
| **Testing** | Mock 4 phases together | Test each node independently |
| **Extensibility** | Hard to add Phase 5 | Add node, wire to graph |

## Success Criteria

1. ✅ All 4 phases generate correct code (matching current monolithic output)
2. ✅ Cumulative validation catches errors per phase
3. ✅ File-level fixes reduce phase regeneration rate by >50%
4. ✅ Phase regeneration recovers >80% of Phase 2/3 failures
5. ✅ User sees specific error ("Phase 2: object inheritance error") not generic ("generation failed")
6. ✅ No regression: same total generation time or better (parallel scenes = same latency)

## Open Questions & Notes

- **State persistence**: How much intermediate state to emit as events? Current: emit all CraftityEvent from generation nodes.
- **Partial completion**: If Phase 3 fails permanenty, should Phase 4 run with partial scenes? Design: emit error, don't run Phase 4.
- **LLM config**: Same LlmConfig used for all 4 phases; could make per-phase overridable (not in scope for v1).

