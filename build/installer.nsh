; Zusätzliche, ausdrückliche Startmenü-Einträge (Ordner "SyZDraw" und Direktlink)
!macro customInstall
  CreateDirectory "$SMPROGRAMS\SyZDraw"
  CreateShortCut "$SMPROGRAMS\SyZDraw\SyZDraw.lnk" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" 0
  CreateShortCut "$SMPROGRAMS\SyZDraw.lnk" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" 0
!macroend

!macro customUnInstall
  Delete "$SMPROGRAMS\SyZDraw\SyZDraw.lnk"
  RMDir "$SMPROGRAMS\SyZDraw"
  Delete "$SMPROGRAMS\SyZDraw.lnk"
!macroend
