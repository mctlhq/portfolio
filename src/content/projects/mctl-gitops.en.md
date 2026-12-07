---
slug: mctl-gitops
lang: en
name: "mctl-gitops"
group: platform
order: 2
repo: https://github.com/mctlhq/mctl-gitops
stack: ["ArgoCD", "Argo Workflows", "Helm", "OpenTofu", "Vault", "k3s"]
summary: "The ArgoCD source of truth: App-of-Apps, tenant and service charts, workflow templates, infrastructure as code."
---

- self-healing sync: Argo CD returns any drift to the state in Git
- Vault with External Secrets as the only secret path
- SOC 2 documentation kit and operational runbooks
- platform skills catalog served over MCP
