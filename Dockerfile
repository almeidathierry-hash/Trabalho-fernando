FROM maven:3.9-eclipse-temurin-17 AS build
WORKDIR /app
COPY pom.xml index.html app.js style.css ./
COPY src ./src
COPY api/catalogo.json ./api/catalogo.json
RUN mvn -B -ntp package

FROM eclipse-temurin:17-jre
WORKDIR /app
COPY --from=build /app/target/encontrou-1.0.0.jar app.jar
EXPOSE 8080
USER 10001
ENTRYPOINT ["java", "-Xmx256m", "-jar", "app.jar"]
