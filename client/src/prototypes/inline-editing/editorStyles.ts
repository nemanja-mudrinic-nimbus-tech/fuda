export const editorStyles = ['wysiwyg', 'live', 'source'] as const

export type EditorStyle = (typeof editorStyles)[number]
