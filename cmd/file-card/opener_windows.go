//go:build windows

package main

import (
	"os"
	"os/exec"
	"path/filepath"
	"syscall"
)

func explorerExe() string {
	windir := os.Getenv("WINDIR")
	if windir == "" {
		windir = `C:\Windows`
	}
	return filepath.Join(windir, "explorer.exe")
}

func openFileWithOS(filePath string) error {
	cmd := exec.Command(explorerExe(), filePath)
	return cmd.Start()
}

func revealInFolderWithOS(filePath string) error {
	exe := explorerExe()
	if _, err := os.Stat(filePath); err == nil {
		// Use SysProcAttr.CmdLine so explorer.exe receives exact `/select,"<path>"`
		// handling spaces, CJK characters, parentheses, and special characters cleanly.
		cmd := exec.Command(exe)
		cmd.SysProcAttr = &syscall.SysProcAttr{
			CmdLine: `explorer.exe /select,"` + filePath + `"`,
		}
		return cmd.Start()
	}
	cmd := exec.Command(exe, filepath.Dir(filePath))
	return cmd.Start()
}
