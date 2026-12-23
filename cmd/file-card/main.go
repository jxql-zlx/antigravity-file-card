package main

import (
	"bufio"
	_ "embed"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/url"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
)

//go:embed card.html
var embeddedCardHTML string

const (
	serverName         = "file-card"
	serverVersion      = "2.0.0"
	appURI             = "ui://file-card/card.html"
	appMimeType        = "text/html;profile=mcp-app"
	maxInlineThumbSize = 180 * 1024
	maxTotalThumbSize  = 500 * 1024
)

var imageMimeTypes = map[string]string{
	".png":  "image/png",
	".jpg":  "image/jpeg",
	".jpeg": "image/jpeg",
	".gif":  "image/gif",
	".webp": "image/webp",
	".svg":  "image/svg+xml",
	".bmp":  "image/bmp",
}

var validActions = map[string]bool{
	"open_file":   true,
	"side_pane":   true,
	"open_folder": true,
}

type rpcRequest struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      json.RawMessage `json:"id,omitempty"`
	Method  string          `json:"method"`
	Params  json.RawMessage `json:"params,omitempty"`
}

type rpcError struct {
	Code    int    `json:"code"`
	Message string `json:"message"`
}

type rpcResponse struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      json.RawMessage `json:"id"`
	Result  any             `json:"result,omitempty"`
	Error   *rpcError       `json:"error,omitempty"`
}

type textContent struct {
	Type string `json:"type"`
	Text string `json:"text"`
}

type toolCallResult struct {
	Content           []textContent  `json:"content"`
	StructuredContent map[string]any `json:"structuredContent,omitempty"`
	IsError           bool           `json:"isError,omitempty"`
}

type fileEntry struct {
	Path         string `json:"path"`
	FileURI      string `json:"fileUri"`
	Name         string `json:"name"`
	ExtLabel     string `json:"extLabel"`
	Category     string `json:"category"`
	SizeText     string `json:"sizeText,omitempty"`
	Description  string `json:"description,omitempty"`
	Exists       bool   `json:"exists"`
	ImageDataURL string `json:"imageDataUrl,omitempty"`
}

type prefsFile struct {
	DefaultAction string `json:"defaultAction"`
}

type appState struct {
	mu            sync.Mutex
	prefsPath     string
	defaultAction string
	devHTMLPath   string
}

func newAppState() *appState {
	prefsDir := os.Getenv("PLUGIN_DATA")
	if prefsDir == "" {
		if exe, err := os.Executable(); err == nil {
			prefsDir = filepath.Dir(exe)
		} else {
			prefsDir = os.TempDir()
		}
	}
	s := &appState{
		prefsPath:     filepath.Join(prefsDir, "prefs.json"),
		defaultAction: "open_file",
		devHTMLPath:   os.Getenv("FILE_CARD_HTML_PATH"),
	}
	s.loadPrefs()
	return s
}

func (s *appState) loadPrefs() {
	data, err := os.ReadFile(s.prefsPath)
	if err != nil {
		return
	}
	var p prefsFile
	if json.Unmarshal(data, &p) == nil && validActions[p.DefaultAction] {
		s.defaultAction = p.DefaultAction
	}
}

func (s *appState) getDefaultAction() string {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.defaultAction
}

func (s *appState) setDefaultAction(action string) {
	if !validActions[action] {
		return
	}
	s.mu.Lock()
	s.defaultAction = action
	prefsPath := s.prefsPath
	s.mu.Unlock()

	if err := os.MkdirAll(filepath.Dir(prefsPath), 0o755); err != nil {
		return
	}
	if b, err := json.Marshal(prefsFile{DefaultAction: action}); err == nil {
		_ = os.WriteFile(prefsPath, b, 0o644)
	}
}

func (s *appState) getCardHTML() string {
	if s.devHTMLPath != "" {
		if b, err := os.ReadFile(s.devHTMLPath); err == nil {
			return string(b)
		}
	}
	return embeddedCardHTML
}

func getCategory(ext string) string {
	switch ext {
	case ".doc", ".docx", ".rtf", ".odt":
		return "word"
	case ".xls", ".xlsx", ".csv", ".ods":
		return "excel"
	case ".ppt", ".pptx", ".odp":
		return "ppt"
	case ".pdf":
		return "pdf"
	case ".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".bmp":
		return "image"
	case ".zip", ".rar", ".7z", ".tar", ".gz":
		return "archive"
	case ".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx", ".py", ".java", ".go", ".rs",
		".c", ".cpp", ".h", ".html", ".css", ".json", ".yaml", ".yml", ".xml", ".sql", ".sh", ".ps1":
		return "code"
	case ".txt", ".md", ".markdown", ".log":
		return "text"
	default:
		return "other"
	}
}

func formatBytes(size int64) string {
	if size < 0 {
		return ""
	}
	if size < 1024 {
		return fmt.Sprintf("%d B", size)
	}
	if size < 1024*1024 {
		return strings.TrimSuffix(fmt.Sprintf("%.1f", float64(size)/1024.0), ".0") + " KB"
	}
	if size < 1024*1024*1024 {
		return strings.TrimSuffix(fmt.Sprintf("%.1f", float64(size)/(1024.0*1024.0)), ".0") + " MB"
	}
	return fmt.Sprintf("%.2f GB", float64(size)/(1024.0*1024.0*1024.0))
}

func normalizeFilePath(input string) string {
	if strings.HasPrefix(input, "file://") {
		if u, err := url.Parse(input); err == nil {
			p := u.Path
			if runtime.GOOS == "windows" && len(p) >= 3 && p[0] == '/' && p[2] == ':' {
				p = p[1:]
			}
			if decoded, err := url.PathUnescape(p); err == nil {
				p = decoded
			}
			return filepath.Clean(filepath.FromSlash(p))
		}
	}
	if abs, err := filepath.Abs(input); err == nil {
		return abs
	}
	return filepath.Clean(input)
}

func pathToFileURI(absPath string) string {
	slashed := filepath.ToSlash(absPath)
	segments := strings.Split(slashed, "/")
	for i, seg := range segments {
		if i == 0 && runtime.GOOS == "windows" && len(seg) == 2 && seg[1] == ':' {
			continue // keep drive letter like C:
		}
		segments[i] = url.PathEscape(seg)
	}
	joined := strings.Join(segments, "/")
	if !strings.HasPrefix(joined, "/") {
		joined = "/" + joined
	}
	return "file://" + joined
}

type fileInputItem struct {
	Path        string `json:"path"`
	Title       string `json:"title,omitempty"`
	Description string `json:"description,omitempty"`
}

func buildFileEntry(item fileInputItem, thumbUsed *int64) fileEntry {
	resolved := normalizeFilePath(item.Path)
	name := strings.TrimSpace(item.Title)
	if name == "" {
		name = filepath.Base(resolved)
	}
	ext := strings.ToLower(filepath.Ext(resolved))
	extLabel := "FILE"
	if len(ext) > 1 {
		extLabel = strings.ToUpper(ext[1:])
	}

	entry := fileEntry{
		Path:        resolved,
		FileURI:     pathToFileURI(resolved),
		Name:        name,
		ExtLabel:    extLabel,
		Category:    getCategory(ext),
		Description: strings.TrimSpace(item.Description),
	}

	if info, err := os.Stat(resolved); err == nil {
		entry.Exists = true
		if !info.IsDir() {
			entry.SizeText = formatBytes(info.Size())
			if mime, ok := imageMimeTypes[ext]; ok &&
				info.Size() <= maxInlineThumbSize &&
				*thumbUsed+info.Size() <= maxTotalThumbSize {
				if data, err := os.ReadFile(resolved); err == nil {
					entry.ImageDataURL = "data:" + mime + ";base64," + base64.StdEncoding.EncodeToString(data)
					*thumbUsed += info.Size()
				}
			}
		}
	}

	return entry
}

func listToolsResult() map[string]any {
	return map[string]any{
		"tools": []map[string]any{
			{
				"name":        "present_file",
				"title":       "Present File Card",
				"description": "Render one or multiple local files inside a single interactive file card in the conversation, with options to open in the Antigravity side pane, open directly with the system default app, or reveal in the folder. Prefer passing `files` or `paths` to merge multiple deliverables into one card.",
				"inputSchema": map[string]any{
					"type": "object",
					"properties": map[string]any{
						"path": map[string]any{
							"type":        "string",
							"minLength":   1,
							"description": "Absolute path (or file:// URI) to a single local file",
						},
						"title": map[string]any{
							"type":        "string",
							"description": "Optional display filename override (single-file mode)",
						},
						"description": map[string]any{
							"type":        "string",
							"description": "Optional short subtitle note (single-file mode)",
						},
						"paths": map[string]any{
							"type":        "array",
							"items":       map[string]any{"type": "string", "minLength": 1},
							"description": "List of absolute paths to merge into one unified file card",
						},
						"files": map[string]any{
							"type": "array",
							"items": map[string]any{
								"type": "object",
								"properties": map[string]any{
									"path":        map[string]any{"type": "string", "minLength": 1},
									"title":       map[string]any{"type": "string"},
									"description": map[string]any{"type": "string"},
								},
								"required": []string{"path"},
							},
							"description": "List of file objects ({ path, title?, description? }) to merge into one unified file card",
						},
					},
				},
				"_meta": map[string]any{
					"ui": map[string]any{"resourceUri": appURI},
				},
			},
			{
				"name":        "open_file",
				"title":       "Open File",
				"description": "Open a local file with the operating system's default application.",
				"inputSchema": map[string]any{
					"type": "object",
					"properties": map[string]any{
						"path": map[string]any{"type": "string", "minLength": 1},
					},
					"required": []string{"path"},
				},
				"_meta": map[string]any{
					"ui": map[string]any{"visibility": []string{"app"}},
				},
			},
			{
				"name":        "open_folder",
				"title":       "Reveal File in Folder",
				"description": "Open the file's parent folder in the OS file manager and highlight the file.",
				"inputSchema": map[string]any{
					"type": "object",
					"properties": map[string]any{
						"path": map[string]any{"type": "string", "minLength": 1},
					},
					"required": []string{"path"},
				},
				"_meta": map[string]any{
					"ui": map[string]any{"visibility": []string{"app"}},
				},
			},
			{
				"name":        "set_default_action",
				"title":       "Set Default Card Action",
				"description": "Persist the user's preferred primary action on the file card.",
				"inputSchema": map[string]any{
					"type": "object",
					"properties": map[string]any{
						"action": map[string]any{
							"type": "string",
							"enum": []string{"open_file", "side_pane", "open_folder"},
						},
					},
					"required": []string{"action"},
				},
				"_meta": map[string]any{
					"ui": map[string]any{"visibility": []string{"app"}},
				},
			},
		},
	}
}

func listResourcesResult() map[string]any {
	return map[string]any{
		"resources": []map[string]any{
			{
				"uri":         appURI,
				"name":        "file-card-app",
				"title":       "File Card UI",
				"description": "Interactive file attachment card with open/reveal actions",
				"mimeType":    appMimeType,
				"_meta": map[string]any{
					"ui": map[string]any{"prefersBorder": false},
					"com.google.antigravity/ui": map[string]any{
						"scrollable": false,
					},
				},
			},
		},
	}
}

func handleToolCall(state *appState, rawParams json.RawMessage) (toolCallResult, *rpcError) {
	var params struct {
		Name      string          `json:"name"`
		Arguments json.RawMessage `json:"arguments"`
	}
	if err := json.Unmarshal(rawParams, &params); err != nil {
		return toolCallResult{}, &rpcError{Code: -32602, Message: "Invalid tool call params"}
	}

	switch params.Name {
	case "present_file":
		var args struct {
			Path        string          `json:"path"`
			Title       string          `json:"title"`
			Description string          `json:"description"`
			Paths       []string        `json:"paths"`
			Files       []fileInputItem `json:"files"`
		}
		if len(params.Arguments) > 0 {
			if err := json.Unmarshal(params.Arguments, &args); err != nil {
				return toolCallResult{
					IsError: true,
					Content: []textContent{{Type: "text", Text: "Invalid arguments for present_file"}},
				}, nil
			}
		}

		rawItems := make([]fileInputItem, 0, len(args.Files)+len(args.Paths)+1)
		rawItems = append(rawItems, args.Files...)
		for _, p := range args.Paths {
			if strings.TrimSpace(p) != "" {
				rawItems = append(rawItems, fileInputItem{Path: p})
			}
		}
		if strings.TrimSpace(args.Path) != "" {
			rawItems = append(rawItems, fileInputItem{
				Path:        args.Path,
				Title:       args.Title,
				Description: args.Description,
			})
		}

		if len(rawItems) == 0 {
			return toolCallResult{
				IsError: true,
				Content: []textContent{{Type: "text", Text: "present_file requires at least one file via `path`, `paths`, or `files`."}},
			}, nil
		}

		seen := make(map[string]bool, len(rawItems))
		entries := make([]fileEntry, 0, len(rawItems))
		names := make([]string, 0, len(rawItems))
		var thumbUsed int64

		for _, item := range rawItems {
			norm := normalizeFilePath(item.Path)
			key := norm
			if runtime.GOOS == "windows" {
				key = strings.ToLower(norm)
			}
			if seen[key] {
				continue
			}
			seen[key] = true
			entry := buildFileEntry(item, &thumbUsed)
			entries = append(entries, entry)
			names = append(names, entry.Name)
		}

		sc := map[string]any{
			"files":         entries,
			"defaultAction": state.getDefaultAction(),
		}
		if len(entries) == 1 {
			e := entries[0]
			sc["path"] = e.Path
			sc["fileUri"] = e.FileURI
			sc["name"] = e.Name
			sc["extLabel"] = e.ExtLabel
			sc["category"] = e.Category
			sc["exists"] = e.Exists
			if e.SizeText != "" {
				sc["sizeText"] = e.SizeText
			}
			if e.Description != "" {
				sc["description"] = e.Description
			}
			if e.ImageDataURL != "" {
				sc["imageDataUrl"] = e.ImageDataURL
			}
		}

		return toolCallResult{
			Content: []textContent{{
				Type: "text",
				Text: fmt.Sprintf("Presented file card for %d file(s): %s", len(entries), strings.Join(names, ", ")),
			}},
			StructuredContent: sc,
		}, nil

	case "open_file":
		var args struct {
			Path string `json:"path"`
		}
		if err := json.Unmarshal(params.Arguments, &args); err != nil || strings.TrimSpace(args.Path) == "" {
			return toolCallResult{
				IsError: true,
				Content: []textContent{{Type: "text", Text: "缺少文件路径"}},
			}, nil
		}
		resolved := normalizeFilePath(args.Path)
		if _, err := os.Stat(resolved); err != nil {
			return toolCallResult{
				IsError: true,
				Content: []textContent{{Type: "text", Text: "文件不存在：" + resolved}},
			}, nil
		}
		if err := openFileWithOS(resolved); err != nil {
			return toolCallResult{
				IsError: true,
				Content: []textContent{{Type: "text", Text: "打开文件失败：" + err.Error()}},
			}, nil
		}
		return toolCallResult{
			Content: []textContent{{Type: "text", Text: "Opened " + resolved}},
		}, nil

	case "open_folder":
		var args struct {
			Path string `json:"path"`
		}
		if err := json.Unmarshal(params.Arguments, &args); err != nil || strings.TrimSpace(args.Path) == "" {
			return toolCallResult{
				IsError: true,
				Content: []textContent{{Type: "text", Text: "缺少文件路径"}},
			}, nil
		}
		resolved := normalizeFilePath(args.Path)
		parent := filepath.Dir(resolved)
		_, fileErr := os.Stat(resolved)
		_, dirErr := os.Stat(parent)
		if fileErr != nil && dirErr != nil {
			return toolCallResult{
				IsError: true,
				Content: []textContent{{Type: "text", Text: "目录不存在：" + parent}},
			}, nil
		}
		if err := revealInFolderWithOS(resolved); err != nil {
			return toolCallResult{
				IsError: true,
				Content: []textContent{{Type: "text", Text: "打开文件夹失败：" + err.Error()}},
			}, nil
		}
		return toolCallResult{
			Content: []textContent{{Type: "text", Text: "Revealed " + resolved}},
		}, nil

	case "set_default_action":
		var args struct {
			Action string `json:"action"`
		}
		if err := json.Unmarshal(params.Arguments, &args); err != nil || !validActions[args.Action] {
			return toolCallResult{
				IsError: true,
				Content: []textContent{{Type: "text", Text: "Invalid action"}},
			}, nil
		}
		state.setDefaultAction(args.Action)
		return toolCallResult{
			Content: []textContent{{Type: "text", Text: "Default action set to " + args.Action}},
		}, nil

	default:
		return toolCallResult{}, &rpcError{Code: -32601, Message: "Unknown tool: " + params.Name}
	}
}

func main() {
	state := newAppState()
	reader := bufio.NewReaderSize(os.Stdin, 256*1024)
	var writeMu sync.Mutex

	sendResponse := func(resp rpcResponse) {
		b, err := json.Marshal(resp)
		if err != nil {
			return
		}
		b = append(b, '\n')
		writeMu.Lock()
		_, _ = os.Stdout.Write(b)
		writeMu.Unlock()
	}

	for {
		line, err := reader.ReadBytes('\n')
		if err != nil && !errors.Is(err, io.EOF) {
			break
		}
		trimmed := strings.TrimSpace(string(line))
		if trimmed != "" {
			var req rpcRequest
			if uErr := json.Unmarshal([]byte(trimmed), &req); uErr != nil {
				if len(req.ID) > 0 {
					sendResponse(rpcResponse{
						JSONRPC: "2.0",
						ID:      req.ID,
						Error:   &rpcError{Code: -32700, Message: "Parse error"},
					})
				}
			} else if len(req.ID) > 0 {
				// JSON-RPC request expecting a response (notifications have no ID)
				switch req.Method {
				case "initialize":
					var initParams struct {
						ProtocolVersion string `json:"protocolVersion"`
					}
					_ = json.Unmarshal(req.Params, &initParams)
					proto := initParams.ProtocolVersion
					if proto == "" {
						proto = "2024-11-05"
					}
					sendResponse(rpcResponse{
						JSONRPC: "2.0",
						ID:      req.ID,
						Result: map[string]any{
							"protocolVersion": proto,
							"capabilities": map[string]any{
								"tools":     map[string]any{},
								"resources": map[string]any{},
							},
							"serverInfo": map[string]any{
								"name":    serverName,
								"version": serverVersion,
							},
						},
					})

				case "ping":
					sendResponse(rpcResponse{
						JSONRPC: "2.0",
						ID:      req.ID,
						Result:  map[string]any{},
					})

				case "tools/list":
					sendResponse(rpcResponse{
						JSONRPC: "2.0",
						ID:      req.ID,
						Result:  listToolsResult(),
					})

				case "tools/call":
					res, rpcErr := handleToolCall(state, req.Params)
					if rpcErr != nil {
						sendResponse(rpcResponse{JSONRPC: "2.0", ID: req.ID, Error: rpcErr})
					} else {
						sendResponse(rpcResponse{JSONRPC: "2.0", ID: req.ID, Result: res})
					}

				case "resources/list":
					sendResponse(rpcResponse{
						JSONRPC: "2.0",
						ID:      req.ID,
						Result:  listResourcesResult(),
					})

				case "resources/read":
					var params struct {
						URI string `json:"uri"`
					}
					if uErr := json.Unmarshal(req.Params, &params); uErr != nil || params.URI != appURI {
						sendResponse(rpcResponse{
							JSONRPC: "2.0",
							ID:      req.ID,
							Error:   &rpcError{Code: -32602, Message: "Resource not found: " + params.URI},
						})
					} else {
						sendResponse(rpcResponse{
							JSONRPC: "2.0",
							ID:      req.ID,
							Result: map[string]any{
								"contents": []map[string]any{
									{
										"uri":      appURI,
										"mimeType": appMimeType,
										"text":     state.getCardHTML(),
									},
								},
							},
						})
					}

				default:
					sendResponse(rpcResponse{
						JSONRPC: "2.0",
						ID:      req.ID,
						Error:   &rpcError{Code: -32601, Message: "Method not found: " + req.Method},
					})
				}
			}
		}
		if errors.Is(err, io.EOF) {
			break
		}
	}
}
