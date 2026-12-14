# Offline contract checks. The pull_request job also exercises the pinned action.
require "yaml"
def load_config(path)
  YAML.safe_load(File.read(File.expand_path("../../.github/" + path, __dir__)))
end

flow = load_config("workflows/release-drafter.yml")
config = load_config("release-drafter.yml")
read_only = { "contents" => "read", "pull-requests" => "read" }
abort "unexpected launch event" unless flow.fetch("on").keys.sort == %w[pull_request push]
abort "unexpected push" unless flow["on"]["push"] == { "branches" => ["main"] }
abort "default access" unless flow["permissions"] == read_only
jobs = flow.fetch("jobs")
abort "unexpected job" unless jobs.keys.sort == %w[draft preview version]
draft = jobs.fetch("draft")
preview = jobs.fetch("preview")
abort "draft access" unless draft["permissions"] == read_only.merge("contents" => "write")
abort "draft trigger" unless draft["if"] == "github.event_name == 'push' && github.ref == 'refs/heads/main' && github.repository == 'serg1210/swarm'"
abort "serialized drafts" unless draft.dig("concurrency", "cancel-in-progress") == false
abort "preview access" if preview.key?("permissions") || preview["if"] != "github.event_name == 'pull_request'"
action = "release-drafter/release-drafter@d1a19e60e81a7e650d00a7de9277f87e439117ea"
abort "version must be read-only" if jobs["version"].key?("permissions")
abort "missing version gate" unless draft["needs"] == "version" && preview["needs"] == "version"
inputs = { "version" => '${{ needs.version.outputs.number }}', "config-name" => "release-drafter.yml", "publish" => false, "latest" => false }
abort "write job must only draft" unless draft["steps"] == [{ "uses" => action, "with" => inputs }]
inputs = inputs.merge("dry-run" => true, "config-name" => 'release-drafter.yml@${{ github.sha }}')
abort "preview must use proposed config in dry run" unless preview["steps"].first == { "id" => "preview", "uses" => action, "with" => inputs }
abort "version mismatch" unless config["tag-template"] == 'v$RESOLVED_VERSION' && config["tag-prefix"] == "v"
abort "lost author attribution" unless config["change-template"].include?('$AUTHORS')
abort "missing change list" unless config["template"].include?('$CHANGES') && config["template"].include?("signed receipts")
abort "missing fallback category" unless config["categories"].count { |c| !c.key?("when") } == 1
abort "changes would be duplicated" unless config["categories"][0...-1].all? { |c| c["exclusive"] && c["when"] }
puts "Release Drafter workflow and template checks passed"
