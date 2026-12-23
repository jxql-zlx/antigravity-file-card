//go:build darwin

package main

import "os/exec"

func openFileWithOS(filePath string) error {
	return exec.Command("open", filePath).Start()
}

func revealInFolderWithOS(filePath string) error {
	return exec.Command("open", "-R", filePath).Start()
}
