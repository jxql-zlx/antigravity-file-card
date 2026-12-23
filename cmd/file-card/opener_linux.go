//go:build !windows && !darwin

package main

import (
	"os/exec"
	"path/filepath"
)

func openFileWithOS(filePath string) error {
	return exec.Command("xdg-open", filePath).Start()
}

func revealInFolderWithOS(filePath string) error {
	return exec.Command("xdg-open", filepath.Dir(filePath)).Start()
}
