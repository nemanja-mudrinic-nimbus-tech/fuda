// fuda is the command inside fuda.app. The web server is another program, in cmd/fuda.
package main

import (
	"bufio"
	"context"
	"errors"
	"flag"
	"fmt"
	"io"
	"os"
	"strings"
	"time"

	"github.com/mattn/go-isatty"

	"fuda/internal/localboard"
	"fuda/internal/version"
)

const help = `fuda %s

Usage:
  fuda check [folder]        List the Problems of the Board in the folder.
                             Exit code: 0 without Problems, 1 with Problems, 2 without a Board.
  fuda init [folder] [flags] Write the files a Board is missing. It never changes the text of a file
                             that exists.

Flags of fuda init:
  --prefix FU                             id prefix of the first Task of a new Board
  --person "<id>, <name>[, <GitHub login>]"  a person for people.md; can be repeated
  --repos acme/app,acme/web               code repositories for repos.md
  --move                                  move a Board from tasks/ into docs/board/ without asking

The folder is the current one when it is left out.
`

const (
	exitOK       = 0
	exitProblems = 1
	exitFailed   = 1
	exitUnusable = 2
)

type terminal struct {
	in          io.Reader
	out, errOut io.Writer
	interactive bool
}

func main() {
	os.Exit(run(os.Args[1:], terminal{
		in:          os.Stdin,
		out:         os.Stdout,
		errOut:      os.Stderr,
		interactive: isatty.IsTerminal(os.Stdin.Fd()),
	}))
}

// A terminal that cannot be written to leaves nothing to tell.
func say(w io.Writer, format string, args ...any) {
	_, _ = fmt.Fprintf(w, format, args...)
}

func run(args []string, t terminal) int {
	if len(args) == 0 {
		return printHelp(t)
	}

	switch args[0] {
	case "check":
		return check(args[1:], t)
	case "init":
		return initBoard(args[1:], t)
	case "help", "-h", "--help":
		return printHelp(t)
	}

	say(t.errOut, "fuda: unknown command %q\n\n", args[0])
	say(t.errOut, help, version.Fuda)

	return exitUnusable
}

func printHelp(t terminal) int {
	say(t.out, help, version.Fuda)

	return exitOK
}

// parse accepts flags before and after the folder; flag stops at the first argument that is not one.
func parse(flags *flag.FlagSet, args []string) (string, error) {
	flags.SetOutput(io.Discard)
	var folders []string
	for {
		if err := flags.Parse(args); err != nil {
			return "", err
		}

		if flags.NArg() == 0 {
			break
		}

		folders = append(folders, flags.Arg(0))
		args = flags.Args()[1:]
	}

	switch len(folders) {
	case 0:
		return ".", nil
	case 1:
		return folders[0], nil
	}

	return "", fmt.Errorf("one folder at most, got %s", strings.Join(folders, " "))
}

func usageError(t terminal, command string, err error) int {
	if errors.Is(err, flag.ErrHelp) {
		return printHelp(t)
	}

	say(t.errOut, "fuda %s: %v\nRun fuda help for the usage.\n", command, err)

	return exitUnusable
}

func check(args []string, t terminal) int {
	folder, err := parse(flag.NewFlagSet("check", flag.ContinueOnError), args)
	if err != nil {
		return usageError(t, "check", err)
	}

	problems, err := localboard.Check(context.Background(), folder)
	if err != nil {
		say(t.errOut, "fuda check: %v\n", err)

		return exitUnusable
	}

	if len(problems) == 0 {
		say(t.out, "No Problems.\n")

		return exitOK
	}

	for _, p := range problems {
		say(t.out, "%s: %s\n", p.Path, p.Reason)
	}

	return exitProblems
}

type list []string

func (l *list) String() string { return strings.Join(*l, ",") }

func (l *list) Set(value string) error {
	*l = append(*l, value)

	return nil
}

func initBoard(args []string, t terminal) int {
	flags := flag.NewFlagSet("init", flag.ContinueOnError)
	prefix := flags.String("prefix", "", "")
	repos := flags.String("repos", "", "")
	move := flags.Bool("move", false, "")
	var people list
	flags.Var(&people, "person", "")

	folder, err := parse(flags, args)
	if err != nil {
		return usageError(t, "init", err)
	}

	fail := func(err error) int {
		say(t.errOut, "fuda init: %v\n", err)

		return exitFailed
	}

	plan, err := localboard.Prepare(folder, people, strings.FieldsFunc(*repos, func(r rune) bool { return r == ',' || r == ' ' }))
	if err != nil {
		return fail(fmt.Errorf("%w\nNothing was moved or written", err))
	}

	answers := bufio.NewReader(t.in)
	if len(plan.Moves) > 0 && !*move {
		if err := confirmMove(plan.Moves, answers, t); err != nil {
			return fail(fmt.Errorf("%w\nNothing was moved or written", err))
		}
	}

	if plan.NeedsPrefix {
		if *prefix == "" {
			*prefix, err = askPrefix(answers, t)
		} else {
			err = localboard.ValidPrefix(*prefix)
		}

		if err != nil {
			return fail(fmt.Errorf("%w\nNothing was written", err))
		}
	}

	changes, err := plan.Apply(*prefix, time.Now())
	for _, c := range changes {
		if c.Action == localboard.Moved {
			say(t.out, "%-8s %s -> %s\n", c.Action, c.From, c.Path)
			continue
		}

		say(t.out, "%-8s %s\n", c.Action, c.Path)
	}

	if err != nil {
		return fail(err)
	}

	printNextSteps(t.out, folder, len(plan.Moves) > 0)

	return exitOK
}

var errNoAnswer = errors.New("nobody can answer here")

func ask(question string, answers *bufio.Reader, t terminal) (string, error) {
	if !t.interactive {
		return "", errNoAnswer
	}

	say(t.out, "%s", question)
	line, err := answers.ReadString('\n')
	if errors.Is(err, io.EOF) && line == "" {
		say(t.out, "\n")

		return "", errNoAnswer
	}

	if err != nil && !errors.Is(err, io.EOF) {
		return "", err
	}

	return strings.TrimSpace(line), nil
}

func confirmMove(moves []localboard.Move, answers *bufio.Reader, t terminal) error {
	say(t.out, "This Board keeps its Tasks in tasks/. fuda init moves it into docs/board/:\n")
	for _, m := range moves {
		slash := ""
		if m.Folder {
			slash = "/"
		}

		say(t.out, "  %s%s -> %s%s\n", m.From, slash, m.To, slash)
	}

	answer, err := ask("Move them? [y/N] ", answers, t)
	if errors.Is(err, errNoAnswer) {
		return fmt.Errorf("%w: run it again with --move to move the Board", err)
	}

	if err != nil {
		return err
	}

	if !strings.EqualFold(answer, "y") && !strings.EqualFold(answer, "yes") {
		return errors.New("the move was not confirmed")
	}

	return nil
}

func askPrefix(answers *bufio.Reader, t terminal) (string, error) {
	for {
		prefix, err := ask("Id prefix for the Tasks (for example FU, which gives FU-1, FU-2): ", answers, t)
		if errors.Is(err, errNoAnswer) {
			return "", fmt.Errorf("%w: run it again with --prefix, for example --prefix FU", err)
		}

		if err != nil {
			return "", err
		}

		if prefix == "" {
			continue
		}

		if err := localboard.ValidPrefix(prefix); err != nil {
			say(t.out, "%v\n", err)
			continue
		}

		return prefix, nil
	}
}

func printNextSteps(out io.Writer, folder string, moved bool) {
	target := ""
	if folder != "." {
		target = " " + folder
		if strings.ContainsAny(folder, " '\"") {
			target = " '" + strings.ReplaceAll(folder, "'", `'\''`) + "'"
		}
	}

	steps := []string{fmt.Sprintf("Run fuda check%s and fix what it lists.", target)}
	if moved {
		steps = append(steps, "Check the links between the moved files and the files that stayed; they can break.")
	}

	steps = append(steps,
		"Commit the files and push them to main.",
		"On GitHub or Azure DevOps: a repository of its own is named fuda-<project>; a code repository is\n"+
			"   listed in FUDA_GITHUB_BOARDS or FUDA_AZURE_BOARDS. On GitHub, install the fuda GitHub App on it.",
		"Code repositories whose Board is elsewhere need the pointer from the Guide (Agent guide).",
	)

	say(out, "\nNext:\n")
	for i, step := range steps {
		say(out, "%d. %s\n", i+1, step)
	}
}
