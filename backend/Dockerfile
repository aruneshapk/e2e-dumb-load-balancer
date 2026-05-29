# Step 1 — Use a machine that has Maven + Java 17 to BUILD the app
FROM maven:3.9-eclipse-temurin-17 AS build
WORKDIR /app
COPY pom.xml .
COPY src ./src
RUN mvn clean package -DskipTests   # compiles and creates a .jar file

# Step 2 — Use a lighter machine to just RUN the .jar
FROM eclipse-temurin:17-jre
WORKDIR /app
COPY --from=build /app/target/*.jar app.jar
EXPOSE 8000
ENTRYPOINT ["java", "-jar", "app.jar"]  # starts the app