FROM node:26-alpine@sha256:c6ad9e9c1d80f6eb607c26b4b0a132ff7a2344fad1c78ea3baa2a7d4c8de6d94 AS builder
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build && node scripts/check-dist.mjs && node scripts/csp-hash.mjs > /app/csp-script-src.txt
RUN HASHES="$(cat /app/csp-script-src.txt)" \
 && sed "s|__SCRIPT_SRC_HASHES__|${HASHES}|g" security-headers.conf > security-headers.rendered.conf \
 && grep -qE "script-src 'self' 'sha(256|384|512)-[A-Za-z0-9+/]+={0,2}'" security-headers.rendered.conf \
 && ! grep -qE "(^|[^'])sha(256|384|512)-" security-headers.rendered.conf \
 && ! grep -q "__SCRIPT_SRC_HASHES__" security-headers.rendered.conf
# The frame document of the MCP App page has its own header file (ADR-0009).
RUN node scripts/csp-hash.mjs --frame > /app/csp-frame.txt \
 && SCRIPTS="$(sed -n 1p /app/csp-frame.txt)" \
 && STYLES="$(sed -n 2p /app/csp-frame.txt)" \
 && sed -e "s|__MCP_FRAME_SCRIPT_HASHES__|${SCRIPTS}|g" -e "s|__MCP_FRAME_STYLE_HASHES__|${STYLES}|g" security-headers-mcp-frame.conf > security-headers-mcp-frame.rendered.conf \
 && grep -qE "script-src ('sha(256|384|512)-[A-Za-z0-9+/]+={0,2}' ?)+;" security-headers-mcp-frame.rendered.conf \
 && grep -qE "style-src ('sha(256|384|512)-[A-Za-z0-9+/]+={0,2}' ?)+;" security-headers-mcp-frame.rendered.conf \
 && ! grep -qE "(^|[^'])sha(256|384|512)-" security-headers-mcp-frame.rendered.conf \
 && ! grep -q "__MCP_FRAME_" security-headers-mcp-frame.rendered.conf

# nginx-unprivileged runs as uid 101 and keeps its pid and temp files under
# /tmp, so the container needs no capabilities and works with a read-only
# root filesystem (base-service step-2 defaults). The numeric USER lets the
# kubelet verify runAsNonRoot. The CSP substitution happens in the builder
# stage so this stage needs no file writes as root.
FROM nginx/nginx-unprivileged:1.31.10-alpine@sha256:0b6e0a5899ea3f5f9cb08ffa346501ffce05bc2e7b88f45e1289386667eaaf97
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/security-headers.rendered.conf /etc/nginx/security-headers.conf
COPY --from=builder /app/security-headers-mcp-frame.rendered.conf /etc/nginx/security-headers-mcp-frame.conf
COPY --from=builder /app/dist/ /usr/share/nginx/html/
USER 101:101
# The config test writes nginx.pid and temp directories into /tmp; clear them
# so the image ships an empty /tmp. A root-owned leftover there crash-looped
# 0.1.45 on a pod without a /tmp emptyDir.
RUN nginx -t && rm -rf /tmp/*
# Port contract: mctl-gitops labs/portfolio sets service.containerPort: 8080
# (mctlhq/mctl-gitops#1943); keep the two in step.
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s CMD wget -q --spider http://127.0.0.1:8080/healthz || exit 1
CMD ["nginx", "-g", "daemon off;"]
