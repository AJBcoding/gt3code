package main

import (
	"encoding/json"
	"path/filepath"
	"strings"
)

func applyT3BridgeRuntimeConfig(tp TemplateParams, env map[string]string) {
	if !templateParamsUseT3Bridge(tp) {
		return
	}
	alias := strings.TrimSpace(tp.Alias)
	if alias == "" {
		alias = strings.TrimSpace(env["GC_AGENT"])
	}
	if alias == "" {
		alias = strings.TrimSpace(tp.InstanceName)
	}
	if alias == "" {
		alias = strings.TrimSpace(tp.TemplateName)
	}
	if alias != "" && strings.TrimSpace(env["GC_ALIAS"]) == "" {
		env["GC_ALIAS"] = alias
	}
	if strings.TrimSpace(env["GC_PROVIDER"]) == "" && tp.ResolvedProvider != nil {
		env["GC_PROVIDER"] = tp.ResolvedProvider.Name
	}
}

func buildT3BridgeStartupEnvelope(tp TemplateParams, startupPrompt string) json.RawMessage {
	if !templateParamsUseT3Bridge(tp) {
		return nil
	}
	provider := ""
	if tp.ResolvedProvider != nil {
		provider = tp.ResolvedProvider.Name
	}
	if provider == "" {
		provider = tp.Env["GC_PROVIDER"]
	}
	envelope := map[string]any{
		"version": 1,
		"gc": map[string]any{
			"cityPath":    tp.Env["GC_CITY_PATH"],
			"cityName":    filepath.Base(tp.Env["GC_CITY_PATH"]),
			"rigName":     tp.RigName,
			"rigPath":     tp.RigRoot,
			"agent":       tp.TemplateName,
			"template":    tp.TemplateName,
			"sessionName": tp.SessionName,
		},
		"runtime": map[string]any{
			"provider":         provider,
			"model":            t3BridgeStartupEnvelopeModel(provider, tp),
			"sessionTransport": tp.EffectiveSessionProvider,
			"runtimeMode":      "full-access",
			"interactionMode":  "default",
			"workDir":          tp.WorkDir,
			"command":          tp.Command,
		},
		"startup": map[string]any{
			"promptTemplate": tp.TemplateName,
			"startupPrompt":  startupPrompt,
			"initialNudge":   tp.Hints.Nudge,
		},
		"context": map[string]any{
			"gcEnv": map[string]any{
				"GC_AGENT":        tp.Env["GC_AGENT"],
				"GC_PROVIDER":     provider,
				"GC_TEMPLATE":     tp.Env["GC_TEMPLATE"],
				"GC_CITY_PATH":    tp.Env["GC_CITY_PATH"],
				"GC_RIG":          tp.Env["GC_RIG"],
				"GC_SESSION_NAME": tp.Env["GC_SESSION_NAME"],
			},
		},
		"resume": map[string]any{
			"policy":                 "match-or-recreate",
			"allowThreadReuse":       true,
			"requiredThreadProvider": provider,
			"requiredThreadModel":    t3BridgeStartupEnvelopeModel(provider, tp),
		},
	}
	data, err := json.Marshal(envelope)
	if err != nil {
		return nil
	}
	return json.RawMessage(data)
}

// isT3BridgeSessionProvider reports whether a city-level session provider
// string routes sessions through the t3bridge runtime — either the native
// "t3bridge" selector or a legacy exec:<script> shim. Unlike
// templateParamsUseT3Bridge (which inspects resolved TemplateParams), this
// operates on the raw provider string available during template resolution
// (p.sessionProvider), so the MCP-delivery gate can recognize t3bridge before
// the envelope is built. t3bridge agents deliver MCP via a direct
// `gc internal project-mcp` run inside Provider.Start rather than via host-side
// stage-1/stage-2 materialization, because t3bridge executes no host PreStart.
func isT3BridgeSessionProvider(sessionProvider string) bool {
	s := strings.TrimSpace(sessionProvider)
	if s == "t3bridge" {
		return true
	}
	if strings.HasPrefix(s, "exec:") {
		return isLegacyT3BridgeExecScript(strings.TrimPrefix(s, "exec:"))
	}
	return false
}

func templateParamsUseT3Bridge(tp TemplateParams) bool {
	sessionProvider := strings.TrimSpace(tp.EffectiveSessionProvider)
	if sessionProvider == "" {
		sessionProvider = strings.TrimSpace(tp.SessionOverride)
	}
	if sessionProvider == "t3bridge" {
		return true
	}
	if strings.HasPrefix(sessionProvider, "exec:") {
		return isLegacyT3BridgeExecScript(strings.TrimPrefix(sessionProvider, "exec:"))
	}
	return false
}

func effectiveSessionProvider(sessionOverride, citySessionProvider string) string {
	if strings.TrimSpace(sessionOverride) != "" {
		return strings.TrimSpace(sessionOverride)
	}
	return strings.TrimSpace(citySessionProvider)
}

func t3BridgeStartupEnvelopeModel(provider string, tp TemplateParams) string {
	if strings.Contains(tp.Command, "--model ") {
		parts := strings.Fields(tp.Command)
		for i := 0; i < len(parts)-1; i++ {
			if parts[i] == "--model" {
				return parts[i+1]
			}
		}
	}
	if v := tp.Env["GC_MODEL"]; v != "" {
		return v
	}
	if provider == "codex" {
		return "gpt-5-codex"
	}
	return "claude-opus-4-6"
}
