// Package templates holds the text of the files a new Board starts with. The Guide shows the same
// text to copy, and a test fails when the two differ.
package templates

import (
	_ "embed"
	"strings"
)

var (
	//go:embed files/stages.md
	stages string
	//go:embed files/TASKS.md
	Workflow []byte
	//go:embed files/SKILL.md
	Skill []byte
	//go:embed files/first-task.md
	firstTask string
)

func Stages(prefix string) []byte {
	if prefix == "" {
		return []byte(strings.Replace(stages, "prefix: <PREFIX>\n", "", 1))
	}

	return []byte(strings.Replace(stages, "<PREFIX>", prefix, 1))
}

func FirstTask(prefix, added string) []byte {
	return []byte(strings.NewReplacer("<PREFIX>", prefix, "YYYY-MM-DD", added).Replace(firstTask))
}
