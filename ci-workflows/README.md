# CI / Pages workflow 文件

Claude GitHub App 无权修改 `.github/workflows/`, 所以这两个 workflow 先放在这里。
合并本 PR 后由仓库所有者执行:

```
git mv ci-workflows/ci.yml .github/workflows/ci.yml
git mv ci-workflows/pages.yml .github/workflows/pages.yml
git rm ci-workflows/README.md
```

并在仓库 Settings → Pages 把 Source 设为 GitHub Actions。
