# Mermaid sample

Intro paragraph before the diagrams.

```mermaid
flowchart LR
  Browser -->|GET docs/source| API
  API -->|content, version| Browser
  Browser -->|POST docs/save| API
```

Text between the diagrams.

```mermaid
sequenceDiagram
  participant U as User
  participant E as Editor
  U->>E: type
  E-->>U: preview
```

A closing paragraph.
