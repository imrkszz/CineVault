# CineVault

Biblioteca pessoal leve, rápida, *local-first* e multiplataforma (**Desktop Tauri v2** + **Android APK Capacitor**) para organizar **Animes**, **Filmes de Anime**, **Filmes** e **Séries** em uma única base de código com estética **Cinema Obsidian** em modo escuro.

> 📱 **Android:** [**Baixar CineVault.apk**](https://github.com/imrkszz/CineVault/releases/latest/download/CineVault.apk) · 💻 **Windows:** [**Baixar CineVault-Setup.exe**](https://github.com/imrkszz/CineVault/releases/latest/download/CineVault-Setup.exe) · [Ver todas as Releases](https://github.com/imrkszz/CineVault/releases/latest)

---

## Principais Recursos

- **4 categorias organizadas:** `Animes`, `Filmes de Anime`, `Filmes` e `Séries` (visualização por categoria ou todas em faixas organizadas).
- **Status enxutos:** apenas `Quero assistir` e `Assistido`.
- **Busca rápida com prévia e descarte:** barra no topo com detecção automática de categoria, prévia imediata com capa, sinopse curta PT-BR, alternativos clicáveis em 1 clique, botões diretos (`Quero assistir` / `Assistido`) e botão **`X` / Cancelar**.
- **Recomendações inteligentes:** baseadas no item adicionado recentemente, combinando APIs de mídia (**AniList/Jikan** + **TMDB**) com curadoria da **Gemini API** (principal) e **Groq API** (fallback real com cooldown de 45–60s e indicador discreto).
- **Sinopse sob demanda + Avaliação pessoal:** a sinopse só aparece ao clicar/tocar no card (modal no desktop / *bottom sheet* no mobile), com estrelas **0.5 a 5.0**, tags rápidas + personalizadas e review pessoal curta.
- **Modo Clean vs. Barra Móvel Manual:** alternável por dispositivo nas Configurações.
  - **Desktop:** Estágio 1 (hover sutil + brilho discreto nas bordas pela paleta da capa), Estágio 2 (~500ms: card infla `~1.2x`, empurra vizinhos suavemente sem cortes e eleva o brilho ambiente a um nível suave/moderado) e rolagem lateral proporcional por proximidade com tempo de estabilidade (~275ms) e cancelamento por movimento vertical no Modo Clean.
  - **Mobile / Touch:** sem estados presos de hover/inflar, filtros roláveis, feedback tátil leve e brilho discreto temporário ao tocar.
- **Local-First + Sync + Backup:** IndexedDB (**Dexie.js**) para leitura/escrita instantânea offline, sincronização opcional em segundo plano com **Supabase** (Last-Write-Wins com *soft-delete*, Email/Senha ou Magic Link) e **Exportar/Importar JSON**.

---

## Desenvolvimento Local

### 1. Instalar dependências

```bash
npm install
```

### 2. Configurar variáveis de ambiente (opcional)

Copie `.env.example` para `.env`:

```bash
cp .env.example .env
```

- **Animes e Filmes de Anime** funcionam imediatamente sem nenhuma chave (via AniList / Jikan).
- Para **Filmes e Séries**, adicione `VITE_TMDB_API_KEY`.
- Para **curadoria de sinopses PT-BR e recomendações por IA**, adicione `VITE_GEMINI_API_KEY` (e opcionalmente `VITE_GROQ_API_KEY` como fallback).
- Todas as chaves também podem ser inseridas ou alteradas diretamente em **Configurações → APIs e IA** dentro do app (salvas localmente no dispositivo).

### 3. Rodar em modo desenvolvimento

```bash
npm run dev
```

Acesse `http://localhost:5173`.

### 4. Testes e Build Web

```bash
npm run typecheck
npm test
npm run build
```

---

## Sincronização com Supabase (Opcional)

1. Crie um projeto gratuito no [Supabase](https://supabase.com).
2. Abra o **SQL Editor** e execute o arquivo [`supabase/schema.sql`](./supabase/schema.sql).
3. Informe `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` no `.env` ou diretamente em **Configurações**.
4. Faça login com **Email/Senha** ou **Magic Link** na tela de Configurações.

---

## Builds Automáticos (GitHub Actions — Sem Instalar Android SDK ou Rust)

O workflow [`.github/workflows/build.yml`](./.github/workflows/build.yml) gera automaticamente a cada `push` em `main` ou execução manual (*workflow_dispatch*):

1. **Android APK (`CineVault-Android-Debug-APK`):** `.apk` pronto para instalar direto no celular, sem necessidade de configurar Secrets.
   - *(Opcional)* Para gerar também **APK Release assinado**, cadastre nos Secrets do repositório: `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` e `ANDROID_KEY_PASSWORD`.
2. **Desktop Windows (`CineVault-Desktop-Windows`):** instaladores `.msi` e `.exe` (Tauri v2).
3. **Desktop Linux (`CineVault-Desktop-Linux`):** pacotes `.AppImage` e `.deb` (Tauri v2).

### Rodar Desktop ou Android localmente (se possuir Rust / Android Studio instalados)

```bash
# Desktop Tauri v2
npm run tauri:dev
npm run tauri:build

# Android Capacitor
npm run cap:sync
npm run cap:android
```
