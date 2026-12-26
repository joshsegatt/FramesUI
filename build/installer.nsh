; Instalador do FramesUI (electron-builder inclui este arquivo sozinho).
; Desinstalar tira o comando framesui que Ajustes instala (src/engine/mcphost.mjs, frames:cli-install). Na atualização o
; desinstalador antigo também roda: aí o comando fica, porque o executável e a CLI continuam no mesmo lugar.
; O comando fica na pasta da pessoa (LOCALAPPDATA): instalado "para todos", o desinstalador usa as pastas de todos, então o
; Delete olha a da pessoa e volta.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    SetShellVarContext current
    Delete "$LOCALAPPDATA\Microsoft\WindowsApps\framesui.cmd"
    ; O endereço framesui:// (src/engine/recipe.mjs), que o app registra ao abrir.
    DeleteRegKey HKCU "Software\Classes\framesui"
    ${if} $installMode == "all"
      SetShellVarContext all
    ${endIf}
  ${endIf}
!macroend
