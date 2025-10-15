# AI Instruction Generation Examples

## 1. Generate Training Dataset

```bash
# React hooks instruction dataset
resolve_library_id: "react"
generate_instruction_dataset:
  - context7CompatibleLibraryID: "/facebook/react"
  - instructionTypes: ["explanation", "implementation", "debugging"]
  - difficulty: "mixed"
  - count: 15
  - topics: ["hooks", "state management", "lifecycle"]
```

## 2. Create System Prompt

```bash
# React developer system prompt
create_system_prompt:
  - context7CompatibleLibraryID: "/facebook/react"
  - specialization: "React Frontend Developer"
  - skillLevel: "senior"
  - includeCodeExamples: true
```

## 3. Generate Q&A Pairs

```bash
# Node.js Q&A for evaluation
generate_qa_pairs:
  - context7CompatibleLibraryID: "/nodejs/node"
  - questionTypes: ["conceptual", "practical", "troubleshooting"]
  - format: "json"
  - count: 20
```

## 4. Use Cases

### Fine-tuning Dataset

- Use `generate_instruction_dataset` for creating training data
- Multiple libraries for diverse knowledge
- Different difficulty levels for comprehensive training

### System Prompts

- Create specialized AI assistants
- Library-specific knowledge injection
- Role-based prompt engineering

### Evaluation Sets

- Generate Q&A pairs for model testing
- Benchmark performance across libraries
- Track improvement over time

### Knowledge Extraction

- Convert documentation to structured data
- Create searchable knowledge bases
- Build internal training materials
