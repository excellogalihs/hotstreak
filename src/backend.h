#pragma once

#include <QObject>
#include <QSettings>
#include <QString>
#include <QVariantList>

// Owns the garage roster and the per-car lap records. The 3D view is a
// renderer only: every car the player can pick comes from here.
class Backend : public QObject {
    Q_OBJECT
    Q_PROPERTY(QVariantList cars READ cars CONSTANT)
    Q_PROPERTY(int selectedCar READ selectedCar WRITE selectCar NOTIFY selectedCarChanged)

public:
    explicit Backend(const QString &settingsPath = {}, QObject *parent = nullptr);

    QVariantList cars() const;
    QVariantMap car(int id) const;
    int selectedCar() const { return m_selectedCar; }

    Q_INVOKABLE void selectCar(int id);
    Q_INVOKABLE bool setBestLap(int id, double seconds);

signals:
    void selectedCarChanged();
    void bestLapsChanged();

private:
    struct Spec {
        int id;
        QString name;
        QString series;
        QString body;
        QString color;
        QString accent;
        int number;
        int speed;
        int accel;
        int grip;
        int handling;
    };

    static QList<Spec> buildRoster();
    double bestLap(int id) const;

    QSettings m_settings;
    QList<Spec> m_roster;
    int m_selectedCar = 0;
};
