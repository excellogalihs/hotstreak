import QtQuick
import QtQuick.Controls
import QtQuick.Controls.Material
import QtQuick.Layouts
import QtWebEngine
import QtWebChannel
import HotStreak 1.0

ApplicationWindow {
    id: win
    width: 1280
    height: 800
    minimumWidth: 820
    minimumHeight: 560
    visible: true
    title: qsTr("Hot Streak — 3D Die-Cast Racer")
    color: "#080a0d"

    Material.theme: Material.Dark
    Material.accent: theme.accent
    Material.roundedScale: theme.radius

    property bool helpVisible: false

    function toggleHelp() {
        helpVisible = !helpVisible;
        if (!helpVisible) view.forceActiveFocus();
    }
    function closeHelp() {
        helpVisible = false;
        view.forceActiveFocus();
    }

    // Modifiers keep these native shortcuts from firing while the user types
    // in the garage search field or drives with W/A/S/D.
    Shortcut { sequence: "Ctrl+?"; context: Qt.ApplicationShortcut; onActivated: win.toggleHelp() }
    Shortcut { sequence: "Ctrl+Q"; context: Qt.ApplicationShortcut; onActivated: Qt.quit() }
    Shortcut { sequence: "Escape"; context: Qt.ApplicationShortcut; onActivated: if (win.helpVisible) win.closeHelp() }

    Item {
        anchors.fill: parent
        LayoutMirroring.enabled: Qt.application.layoutDirection === Qt.RightToLeft
        LayoutMirroring.childrenInherit: true

        WebEngineView {
            id: view
            anchors.fill: parent
            url: "qrc:/web/index.html"
            webChannel: channel
            settings.javascriptEnabled: true
            settings.webGLEnabled: true
            settings.localContentCanAccessRemoteUrls: false
            Component.onCompleted: forceActiveFocus()
        }

        // A C++ bridge exposes the native state synchronously. QML functions
        // would become Promises over WebChannel and render as
        // "[object Promise]" in the HTML UI.
        HotBridge {
            id: bridge
            WebChannel.id: "bridge"
            Component.onCompleted: bridge.initialize(backend, theme, translator)
        }

        WebChannel {
            id: channel
            registeredObjects: [bridge]
        }

        Rectangle {
            id: helpOverlay
            visible: win.helpVisible
            anchors.fill: parent
            color: "#d9080a0d"
            z: 10

            MouseArea {
                anchors.fill: parent
                onClicked: win.closeHelp()
            }

            ColumnLayout {
                anchors.centerIn: parent
                width: Math.min(560, parent.width - 48)
                spacing: 14

                Label {
                    text: qsTr("Keyboard shortcuts")
                    font.pixelSize: 30
                    font.bold: true
                    color: theme.accent
                    Layout.alignment: Qt.AlignHCenter
                }
                Label {
                    text: qsTr("Garage: ← → pick a car · Enter start race")
                    Layout.alignment: Qt.AlignHCenter
                }
                Label {
                    text: qsTr("Race: W / ↑ gas · S / ↓ brake · A D steer · Space drift")
                    Layout.alignment: Qt.AlignHCenter
                }
                Label {
                    text: qsTr("R restart · Shift boost · P pause · G garage · M mute")
                    Layout.alignment: Qt.AlignHCenter
                }
                Label {
                    text: qsTr("Ctrl+? toggle help · Ctrl+Q quit")
                    Layout.alignment: Qt.AlignHCenter
                }
                Button {
                    text: qsTr("Close")
                    Layout.alignment: Qt.AlignHCenter
                    onClicked: win.closeHelp()
                }
            }
        }
    }
}
