QT += core gui qml quick quickcontrols2 dbus webenginequick

CONFIG += c++17 release
TARGET = hotstreak
TEMPLATE = app

HEADERS += \
    src/backend.h \
    src/bridge.h \
    src/theme.h \
    src/translator.h

SOURCES += \
    src/main.cpp \
    src/backend.cpp \
    src/bridge.cpp \
    src/theme.cpp \
    src/translator.cpp

RESOURCES += src/resources.qrc
