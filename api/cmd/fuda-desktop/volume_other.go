//go:build !darwin

package main

func onReadOnlyVolume(string) bool {
	return false
}
