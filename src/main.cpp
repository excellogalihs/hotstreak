// Hot Streak — a 3D die-cast racer with a fifty-car garage.

#include <QGuiApplication>
#include <QIcon>
#include <QQmlApplicationEngine>
#include <QQmlContext>
#include <QQuickStyle>
#include <QUrl>
#include <QtQml/qqml.h>

#include "backend.h"
#include "bridge.h"
#include "theme.h"
#include "translator.h"

int main(int argc, char *argv[]) {
    // SwiftShader keeps the 3D views alive on machines without a usable GPU.
    if (qEnvironmentVariableIsEmpty("QTWEBENGINE_CHROMIUM_FLAGS"))
        qputenv("QTWEBENGINE_CHROMIUM_FLAGS", "--ignore-gpu-blocklist --enable-unsafe-swiftshader");

    QGuiApplication app(argc, argv);
    app.setApplicationName(QStringLiteral("hotstreak"));
    app.setApplicationVersion(QStringLiteral("0.1.0"));
    app.setDesktopFileName(QStringLiteral("hotstreak"));
    app.setWindowIcon(QIcon::fromTheme(QStringLiteral("hotstreak")));

    QQuickStyle::setStyle(QStringLiteral("Material"));
    qmlRegisterType<Bridge>("HotStreak", 1, 0, "HotBridge");

    Translator translator;
    app.installTranslator(&translator);
    Theme theme;
    Backend backend;

    QQmlApplicationEngine engine;
    QObject::connect(&translator, &Translator::changed, &engine, &QQmlEngine::retranslate);
    engine.rootContext()->setContextProperty(QStringLiteral("translator"), &translator);
    engine.rootContext()->setContextProperty(QStringLiteral("theme"), &theme);
    engine.rootContext()->setContextProperty(QStringLiteral("backend"), &backend);
    engine.load(QUrl(QStringLiteral("qrc:/Main.qml")));
    if (engine.rootObjects().isEmpty())
        return 1;

    return app.exec();
}
