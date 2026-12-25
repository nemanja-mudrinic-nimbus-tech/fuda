---
format: 0.3
prefix: <PREFIX>
stages:
  - name: Backlog
    status: [backlog]
  - name: In progress
    status: [in progress]
  - name: In review
    status: [in review]
    when: pr-open
  - name: Merged
    status: [merged]
  - name: Testing
    status: [testing]
  - name: Validated
    status: [validated]
  - name: Done
    status: [done]
---
