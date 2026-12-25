package taskfiles

import (
	"errors"
	"fmt"
	"path"
	"regexp"
	"strconv"
	"strings"

	"go.yaml.in/yaml/v3"
)

// ConfigFiles are the Board-config file names in the Board folder.
var ConfigFiles = []string{"stages.md", "labels.md", "people.md", "repos.md"}

func parseConfig(files map[string][]byte, layout Layout, problems *[]Problem) Config {
	var c Config
	for _, name := range ConfigFiles {
		p := path.Join(layout.BoardDir, name)
		content, ok := files[p]
		if !ok {
			continue
		}
		warnings, err := decodeConfigFile(name, content, &c)
		if err != nil {
			*problems = append(*problems, Problem{Path: p, Reason: err.Error() + "; ignored, derived from the tasks instead"})
		}
		for _, w := range warnings {
			*problems = append(*problems, Problem{Path: p, Reason: w})
		}
	}
	return c
}

// ValidateConfig reports why fuda would ignore the Board-config file.
func ValidateConfig(name string, content []byte) error {
	_, err := decodeConfigFile(name, content, &Config{})
	return err
}

func decodeConfigFile(name string, content []byte, c *Config) (warnings []string, err error) {
	decoders := map[string]func(map[string]*yaml.Node) error{
		"stages.md": func(keys map[string]*yaml.Node) error {
			return decodeStages(required(keys, "stages"), &c.Stages, &warnings)
		},
		"labels.md": func(keys map[string]*yaml.Node) error {
			if err := decodeLabelGroups(required(keys, "groups"), &c.LabelGroups); err != nil {
				return err
			}
			if colors, ok := keys["colors"]; ok {
				return colors.Decode(&c.LabelColors)
			}
			return nil
		},
		"people.md": func(keys map[string]*yaml.Node) error {
			return decodePeople(required(keys, "people"), &c.People)
		},
		"repos.md": func(keys map[string]*yaml.Node) error {
			return decodeCodeRepos(required(keys, "code_repos"), &c.CodeRepos)
		},
	}
	err = decodeConfig(content, decoders[name])
	return warnings, err
}

var missingKey = &yaml.Node{}

func required(keys map[string]*yaml.Node, key string) *yaml.Node {
	if n, ok := keys[key]; ok {
		return n
	}
	return missingKey
}

func decodeConfig(content []byte, decode func(map[string]*yaml.Node) error) error {
	front, _, err := splitFrontmatter(content)
	if err != nil {
		return err
	}
	var doc yaml.Node
	if err := yaml.Unmarshal(front, &doc); err != nil {
		return errors.New("invalid YAML: " + err.Error())
	}
	pairs, err := mappingPairs(&doc)
	if err != nil {
		return err
	}
	keys := map[string]*yaml.Node{}
	for _, p := range pairs {
		keys[p.key] = p.value
	}
	return decode(keys)
}

type stageEntry struct {
	Name     string    `yaml:"name"`
	Status   []string  `yaml:"status"`
	When     string    `yaml:"when"`
	Activity bool      `yaml:"activity"`
	Days     yaml.Node `yaml:"days"`
}

const defaultDoneDays = 14

func decodeStages(n *yaml.Node, dst *[]Stage, warnings *[]string) error {
	if n == missingKey {
		return errors.New("stages: missing the stages key")
	}
	var entries []stageEntry
	if err := n.Decode(&entries); err != nil {
		return fmt.Errorf("stages: %w", err)
	}
	if len(entries) == 0 {
		return errors.New("stages: the list is empty")
	}
	stages := make([]Stage, 0, len(entries))
	var stageWarnings []string
	hasDone := false
	for i, e := range entries {
		if e.Name == "" {
			return fmt.Errorf("stages: entry %d has no name", i+1)
		}
		switch e.When {
		case "", "pr-open":
			if len(e.Status) == 0 && e.When == "" {
				return fmt.Errorf("stages: %q needs a status list, when: pr-open or when: done", e.Name)
			}
			stages = append(stages, Stage{Name: e.Name, Statuses: e.Status, WhenPROpen: e.When == "pr-open", Activity: e.Activity})
		case "done":
			if len(e.Status) > 0 {
				return fmt.Errorf("stages: %q has when: done, which takes no status list", e.Name)
			}
			if hasDone {
				stageWarnings = append(stageWarnings, fmt.Sprintf("stages: %q is a second when: done entry; ignored", e.Name))
				continue
			}
			hasDone = true
			days, ok := doneDays(e.Days)
			if !ok {
				stageWarnings = append(stageWarnings, fmt.Sprintf("stages: %q has days %q, not a positive whole number; uses %d", e.Name, e.Days.Value, defaultDoneDays))
			}
			stages = append(stages, Stage{Name: e.Name, WhenDone: true, Days: days, Activity: e.Activity})
		default:
			return fmt.Errorf("stages: %q has unknown when %q (only pr-open or done)", e.Name, e.When)
		}
	}
	*dst = stages
	*warnings = stageWarnings
	return nil
}

func doneDays(n yaml.Node) (int, bool) {
	if n.Kind == 0 {
		return defaultDoneDays, true
	}
	days, err := strconv.Atoi(n.Value)
	if n.Kind != yaml.ScalarNode || err != nil || days < 1 {
		return defaultDoneDays, false
	}
	return days, true
}

func decodeLabelGroups(n *yaml.Node, dst *[]LabelGroup) error {
	if n == missingKey {
		return errors.New("groups: missing the groups key")
	}
	if n.Kind != yaml.MappingNode {
		return errors.New("groups: expected a mapping of group names to value lists")
	}
	groups := make([]LabelGroup, 0, len(n.Content)/2)
	for i := 0; i+1 < len(n.Content); i += 2 {
		values, err := stringList(n.Content[i+1])
		if err != nil {
			return fmt.Errorf("groups: %q: %w", n.Content[i].Value, err)
		}
		groups = append(groups, LabelGroup{Name: n.Content[i].Value, Values: values})
	}
	*dst = groups
	return nil
}

type personEntry struct {
	ID      string   `yaml:"id"`
	Name    string   `yaml:"name"`
	Aliases []string `yaml:"aliases"`
	GitHub  string   `yaml:"github"`
	Kind    string   `yaml:"kind"`
}

func decodePeople(n *yaml.Node, dst *[]Person) error {
	if n == missingKey {
		return errors.New("people: missing the people key")
	}
	var entries []personEntry
	if err := n.Decode(&entries); err != nil {
		return fmt.Errorf("people: %w", err)
	}
	people := make([]Person, 0, len(entries))
	seen := map[string]bool{}
	for i, e := range entries {
		if e.ID == "" {
			return fmt.Errorf("people: entry %d has no id", i+1)
		}
		if seen[strings.ToLower(e.ID)] {
			return fmt.Errorf("people: id %q is listed twice", e.ID)
		}
		seen[strings.ToLower(e.ID)] = true
		if e.Name == "" {
			return fmt.Errorf("people: %q has no name", e.ID)
		}
		switch e.Kind {
		case "":
			e.Kind = KindHuman
		case KindHuman, KindAgent:
		default:
			return fmt.Errorf("people: %q has unknown kind %q (human or agent)", e.ID, e.Kind)
		}
		people = append(people, Person(e))
	}
	*dst = people
	return nil
}

var codeRepo = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9._-]*(/[A-Za-z0-9][A-Za-z0-9._-]*){1,2}$`)

func decodeCodeRepos(n *yaml.Node, dst *[]string) error {
	if n == missingKey {
		return errors.New("code_repos: missing the code_repos key")
	}
	repos, err := stringList(n)
	if err != nil {
		return fmt.Errorf("code_repos: %w", err)
	}
	for _, repo := range repos {
		if !codeRepo.MatchString(repo) || strings.Contains(repo, "..") {
			return fmt.Errorf("code_repos: %q is not a repository like org/app", repo)
		}
	}
	*dst = repos
	return nil
}
