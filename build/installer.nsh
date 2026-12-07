; Zusätzliche, ausdrückliche Startmenü-Einträge (Ordner "SyzDraw" und Direktlink)
!macro customInstall
  CreateDirectory "$SMPROGRAMS\SyzDraw"
  CreateShortCut "$SMPROGRAMS\SyzDraw\SyzDraw.lnk" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" 0
  CreateShortCut "$SMPROGRAMS\SyzDraw.lnk" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" 0
!macroend

!macro customUnInstall
  Delete "$SMPROGRAMS\SyzDraw\SyzDraw.lnk"
  RMDir "$SMPROGRAMS\SyzDraw"
  Delete "$SMPROGRAMS\SyzDraw.lnk"
!macroend
