package board

import "testing"

func TestLinkPath(t *testing.T) {
	for link, want := range map[string]string{
		"fuda://github/nimbus-tech-io/fuda-tickets/task/FU-47":    "/github/nimbus-tech-io/fuda-tickets/?task=FU-47",
		"fuda://azure/acme/My%20Project/fuda-tasks/task/A-1":      "/azure/acme/My%20Project/fuda-tasks/?task=A-1",
		"fuda://github/o/r/task/A%26B%3D1":                        "/github/o/r/?task=A%26B%3D1",
		"fuda://github/o/r/docs/architecture.md":                  "/github/o/r/docs/architecture.md",
		"fuda://azure/acme/Team/r/docs/adr/0015%20a%20b%3F%23.md": "/azure/acme/Team/r/docs/adr/0015%20a%20b%3F%23.md",
		"fuda://github/o/r/docs/caf%C3%A9.md":                     "/github/o/r/docs/caf%C3%A9.md",
		"fuda://github/o/r/task/A-1?utm=slack#top":                "/github/o/r/?task=A-1",
	} {
		if got, err := LinkPath(link); err != nil || got != want {
			t.Errorf("LinkPath(%q) = %q, %v; want %q", link, got, err, want)
		}
	}
}

func TestLinkPathRefuses(t *testing.T) {
	for _, link := range []string{
		"",
		"https://github/o/r/task/A-1",
		"fuda://github/owner",
		"fuda://github/o/r",
		"fuda://github/o/r/task",
		"fuda://github/o/r/task/",
		"fuda://github/o/r/task/A-1/more",
		"fuda://github/o/r/docs",
		"fuda://github/o/r/docs/a//b.md",
		"fuda://github/o/r/docs/../secret.md",
		"fuda://github/o/r/docs/%2E%2E/secret.md",
		"fuda://github/o/r/docs/a%2F..%2Fb.md",
		"fuda://github/o/r/archive/A-1",
		"fuda://github/o/../task/A-1",
		"fuda://github/o/-r/task/A-1",
		"fuda://azure/acme/r/task/A-1",
		"fuda://local/x/task/A-1",
		"fuda://gitlab/o/r/task/A-1",
		"fuda://user@github/o/r/task/A-1",
		"fuda://github:80/o/r/task/A-1",
		"fuda://github/o/r/task/%zz",
	} {
		if got, err := LinkPath(link); err == nil {
			t.Errorf("LinkPath(%q) = %q; want an error", link, got)
		}
	}
}
