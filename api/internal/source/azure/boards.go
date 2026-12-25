package azure

import (
	"context"
	"errors"
	"net/url"
	"slices"
	"strings"

	"fuda/internal/board"
)

func ListBoards(ctx context.Context, listed []string) ([]string, error) {
	source := New(Repo{}, "")
	return source.listBoards(ctx, listed)
}

func isBoard(name, fullName string, listed []string) bool {
	return strings.HasPrefix(name, board.BoardPrefix) || slices.ContainsFunc(listed, func(l string) bool { return strings.EqualFold(l, fullName) })
}

func (s *Source) listBoards(ctx context.Context, listed []string) ([]string, error) {
	var profile struct {
		ID string `json:"id"`
	}
	if err := s.getJSON(ctx, s.accounts, "/_apis/profile/profiles/me", nil, &profile); err != nil {
		return nil, err
	}
	var accounts struct {
		Value []struct {
			Name string `json:"accountName"`
		} `json:"value"`
	}
	if err := s.getJSON(ctx, s.accounts, "/_apis/accounts", url.Values{"memberId": {profile.ID}}, &accounts); err != nil {
		return nil, err
	}
	var names []string
	for _, account := range accounts.Value {
		var repos struct {
			Value []struct {
				Name    string `json:"name"`
				Project struct {
					Name string `json:"name"`
				} `json:"project"`
			} `json:"value"`
		}
		err := s.getJSON(ctx, s.host+"/"+url.PathEscape(account.Name), "/_apis/git/repositories", nil, &repos)
		// an organization that blocks this app must not hide the others
		if errors.Is(err, board.ErrUnauthorized) || errors.Is(err, board.ErrForbidden) {
			continue
		}
		// any other failure fails the listing, so the client keeps the Boards it already has
		if err != nil {
			return nil, err
		}
		for _, repo := range repos.Value {
			fullName := account.Name + "/" + repo.Project.Name + "/" + repo.Name
			if isBoard(repo.Name, fullName, listed) {
				names = append(names, fullName)
			}
		}
	}
	return names, nil
}
