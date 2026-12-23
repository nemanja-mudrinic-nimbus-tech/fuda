package taskfiles

import "testing"

func TestTextIsReplacedUnderTheFrontMatterAsItIs(t *testing.T) {
	tests := []struct {
		name, content, text, replacement, want string
	}{
		{"LF", "---\nid: T-1\n---\n\nOld\n", "\nOld\n", "\nNew\n", "---\nid: T-1\n---\n\nNew\n"},
		{"CRLF", "---\r\nid: T-1\r\n---\r\n\r\nOld\r\n", "\r\nOld\r\n", "\r\nNew\r\n", "---\r\nid: T-1\r\n---\r\n\r\nNew\r\n"},
		{"byte order mark", "\ufeff---\nid: T-1\n---\nOld\n", "Old\n", "New\n", "\ufeff---\nid: T-1\n---\nNew\n"},
		{"no final newline", "---\nid: T-1\n---\nOld", "Old", "New", "---\nid: T-1\n---\nNew"},
		{"emptied text", "---\nid: T-1\n---\nOld\n", "Old\n", "", "---\nid: T-1\n---\n"},
		{"nothing after the fence", "---\r\nid: T-1\r\n---", "", "New", "---\r\nid: T-1\r\n---\r\nNew"},
		{"nothing after the fence, still empty", "---\nid: T-1\n---", "", "", "---\nid: T-1\n---"},
		{"a rule in the text", "---\nid: T-1\n---\na\n---\nb\n", "a\n---\nb\n", "c\n", "---\nid: T-1\n---\nc\n"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := string(TextOf([]byte(tt.content))); got != tt.text {
				t.Errorf("text: got %q, want %q", got, tt.text)
			}
			content := []byte(tt.content)
			if got := string(ReplaceText(content, []byte(tt.replacement))); got != tt.want {
				t.Errorf("replaced: got %q, want %q", got, tt.want)
			}
			if string(content) != tt.content {
				t.Errorf("the input was changed: %q", content)
			}
		})
	}
}
