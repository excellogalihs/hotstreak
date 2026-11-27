#pragma once

#include <QObject>
#include <QString>
#include <QStringList>
#include <QVariantList>

#include "backend.h"
#include "theme.h"
#include "translator.h"

// One plain QObject exposed over QWebChannel. C++ Q_INVOKABLE methods return
// their values synchronously, unlike QML functions, which WebChannel wraps in
// Promises and would print as "[object Promise]" in the page.
class Bridge : public QObject {
    Q_OBJECT
    Q_PROPERTY(QVariantList cars READ cars CONSTANT)
    Q_PROPERTY(int selectedCar READ selectedCar NOTIFY selectedCarChanged)
    Q_PROPERTY(QString accent READ accent NOTIFY accentChanged)
    Q_PROPERTY(QString language READ language NOTIFY languageChanged)

public:
    explicit Bridge(QObject *parent = nullptr);

    QVariantList cars() const;
    int selectedCar() const;
    QString accent() const;
    QString language() const;

    Q_INVOKABLE void initialize(QObject *backend, QObject *theme, QObject *translator);
    Q_INVOKABLE QString tr(const QString &sourceText) const;
    Q_INVOKABLE QStringList translateMany(const QStringList &sources) const;
    Q_INVOKABLE void selectCar(int id);
    Q_INVOKABLE bool setBestLap(int id, double seconds);

signals:
    void changed();
    void selectedCarChanged();
    void accentChanged();
    void languageChanged();

private:
    Backend *m_backend = nullptr;
    Theme *m_theme = nullptr;
    Translator *m_translator = nullptr;
};
